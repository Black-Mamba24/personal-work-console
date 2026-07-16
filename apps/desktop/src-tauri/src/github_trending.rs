use reqwest::{
    header::{ACCEPT, USER_AGENT},
    Client, Request, StatusCode, Url,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::time::Duration;

const GITHUB_BASE_URL: &str = "https://github.com";
const GITHUB_API_BASE_URL: &str = "https://api.github.com";
const GITHUB_USER_AGENT: &str = "pwc-github-trending/0.1";
const DEEPSEEK_URL: &str = "https://api.deepseek.com/chat/completions";
const DEEPSEEK_MODEL: &str = "deepseek-v4-flash";
const REQUEST_TIMEOUT_SECS: u64 = 15;
const MAX_SUMMARY_ITEMS: usize = 100;
const MAX_SOURCE_CHARS: usize = 6000;
const DEEPSEEK_SYSTEM_PROMPT: &str = r#"你负责把 GitHub 项目原始简介整理为简洁中文简介。
只返回一个 JSON object，且只包含 items 数组。数组每项只包含输入中的 id 和 summary。
summary 必须是自然中文，最多 150 个字符，只描述项目解决的问题、核心功能、适用场景、技术亮点或差异化能力。
排除安装步骤、命令、使用教程、API 参数、配置、部署、Docker/npm/pip/brew、Badge、目录、贡献、License、赞助和版本日志。
不得编造源文案没有提供的事实。"#;

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct GithubSummaryInput {
    id: String,
    source_kind: String,
    text: String,
}

fn request_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(REQUEST_TIMEOUT_SECS))
        .build()
        .map_err(|error| error.to_string())
}

fn trending_url(period: &str) -> Result<Url, String> {
    let since = match period {
        "weekly" => "weekly",
        "monthly" => "monthly",
        _ => return Err("GitHub Trending 周期无效".to_string()),
    };
    let mut url =
        Url::parse(&format!("{GITHUB_BASE_URL}/trending")).map_err(|error| error.to_string())?;
    url.query_pairs_mut().append_pair("since", since);
    Ok(url)
}

fn is_owner(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn is_repository(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
}

fn readme_url(owner: &str, repository: &str) -> Result<Url, String> {
    if !is_owner(owner) || !is_repository(repository) {
        return Err("GitHub 仓库坐标无效".to_string());
    }

    let mut url = Url::parse(GITHUB_API_BASE_URL).map_err(|error| error.to_string())?;
    url.path_segments_mut()
        .map_err(|_| "GitHub README URL 无法构造".to_string())?
        .extend(["repos", owner, repository, "readme"]);
    Ok(url)
}

fn is_allowed_repository_url(value: &str) -> bool {
    let Ok(url) = Url::parse(value) else {
        return false;
    };
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || url.port().is_some()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return false;
    }

    let Some(segments) = url.path_segments() else {
        return false;
    };
    let segments = segments.collect::<Vec<_>>();
    segments.len() == 2 && is_owner(segments[0]) && is_repository(segments[1])
}

fn classify_readme_status(status: StatusCode) -> Result<bool, String> {
    if status == StatusCode::NOT_FOUND {
        return Ok(false);
    }
    if status.is_success() {
        return Ok(true);
    }
    Err(format!("GitHub README 请求失败：HTTP {}", status.as_u16()))
}

fn trending_request(client: &Client, period: &str) -> Result<Request, String> {
    client
        .get(trending_url(period)?)
        .header(USER_AGENT, GITHUB_USER_AGENT)
        .build()
        .map_err(|error| error.to_string())
}

fn readme_request(client: &Client, owner: &str, repository: &str) -> Result<Request, String> {
    client
        .get(readme_url(owner, repository)?)
        .header(USER_AGENT, GITHUB_USER_AGENT)
        .header(ACCEPT, "application/vnd.github.raw+json")
        .build()
        .map_err(|error| error.to_string())
}

fn validate_summary_inputs(api_key: &str, items: &[GithubSummaryInput]) -> Result<(), String> {
    if api_key.trim().is_empty() {
        return Err("DeepSeek API Key 不能为空".to_string());
    }
    if items.is_empty() || items.len() > MAX_SUMMARY_ITEMS {
        return Err("DeepSeek 摘要数量必须在 1 到 100 之间".to_string());
    }
    if items.iter().any(|item| {
        item.id.trim().is_empty()
            || item.text.trim().is_empty()
            || item.text.chars().count() > MAX_SOURCE_CHARS
            || !matches!(item.source_kind.as_str(), "trending-description" | "readme")
    }) {
        return Err("DeepSeek 摘要输入无效".to_string());
    }
    Ok(())
}

fn deepseek_request(
    client: &Client,
    api_key: &str,
    items: &[GithubSummaryInput],
) -> Result<Request, String> {
    validate_summary_inputs(api_key, items)?;
    let user_content = serde_json::to_string(&json!({ "items": items }))
        .map_err(|_| "DeepSeek 请求构造失败".to_string())?;
    let body = json!({
        "model": DEEPSEEK_MODEL,
        "messages": [
            { "role": "system", "content": DEEPSEEK_SYSTEM_PROMPT },
            { "role": "user", "content": user_content }
        ],
        "thinking": { "type": "disabled" },
        "response_format": { "type": "json_object" },
        "max_tokens": 10000,
        "stream": false
    });

    client
        .post(DEEPSEEK_URL)
        .bearer_auth(api_key.trim())
        .json(&body)
        .build()
        .map_err(|_| "DeepSeek 请求构造失败".to_string())
}

fn extract_deepseek_content(payload: Value) -> Result<String, String> {
    payload
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
        .and_then(|choice| choice.get("message"))
        .and_then(|message| message.get("content"))
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|content| !content.is_empty())
        .map(str::to_string)
        .ok_or_else(|| "DeepSeek 响应缺少有效 content".to_string())
}

#[tauri::command]
pub(crate) async fn fetch_github_trending(period: String) -> Result<String, String> {
    let client = request_client()?;
    let response = client
        .execute(trending_request(&client, &period)?)
        .await
        .map_err(|error| error.to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "GitHub Trending 请求失败：HTTP {}",
            response.status().as_u16()
        ));
    }
    response.text().await.map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn fetch_github_readme(
    owner: String,
    repository: String,
) -> Result<Option<String>, String> {
    let client = request_client()?;
    let response = client
        .execute(readme_request(&client, &owner, &repository)?)
        .await
        .map_err(|error| error.to_string())?;
    if !classify_readme_status(response.status())? {
        return Ok(None);
    }
    response
        .text()
        .await
        .map(Some)
        .map_err(|error| error.to_string())
}

#[tauri::command]
pub(crate) async fn translate_github_summaries(
    api_key: String,
    items: Vec<GithubSummaryInput>,
) -> Result<String, String> {
    let client = request_client()?;
    let response = client
        .execute(deepseek_request(&client, &api_key, &items)?)
        .await
        .map_err(|_| "DeepSeek 请求失败".to_string())?;
    if !response.status().is_success() {
        return Err(format!(
            "DeepSeek 请求失败：HTTP {}",
            response.status().as_u16()
        ));
    }
    let payload = response
        .json::<Value>()
        .await
        .map_err(|_| "DeepSeek 响应无法解析".to_string())?;
    extract_deepseek_content(payload)
}

#[tauri::command]
pub(crate) fn open_github_repository_url(url: String) -> Result<(), String> {
    if !is_allowed_repository_url(&url) {
        return Err("只允许打开 GitHub 仓库链接".to_string());
    }
    crate::open_url_with_system_command(&url, "打开 GitHub 仓库失败")
}

#[cfg(test)]
mod tests {
    use super::*;
    use reqwest::{header, StatusCode};
    use serde_json::Value;

    fn input(id: &str, source_kind: &str, text: &str) -> GithubSummaryInput {
        GithubSummaryInput {
            id: id.to_string(),
            source_kind: source_kind.to_string(),
            text: text.to_string(),
        }
    }

    #[test]
    fn trending_urls_are_fixed() {
        assert_eq!(
            trending_url("weekly").unwrap().as_str(),
            "https://github.com/trending?since=weekly"
        );
        assert_eq!(
            trending_url("monthly").unwrap().as_str(),
            "https://github.com/trending?since=monthly"
        );
        assert_eq!(
            trending_url("daily").unwrap_err(),
            "GitHub Trending 周期无效"
        );
    }

    #[test]
    #[ignore = "需要访问公开 GitHub Trending 页面"]
    fn live_github_trending_request_succeeds() {
        for period in ["weekly", "monthly"] {
            let html = tauri::async_runtime::block_on(fetch_github_trending(period.to_string()))
                .expect("GitHub Trending 请求应成功");
            assert!(html.contains("Box-row"));
        }
    }

    #[test]
    fn readme_url_rejects_path_injection() {
        assert!(readme_url("openai", "codex").is_ok());
        assert!(readme_url("../openai", "codex").is_err());
        assert!(readme_url("openai", "codex/readme").is_err());
    }

    #[test]
    fn repository_url_allows_exact_github_repo_only() {
        assert!(is_allowed_repository_url("https://github.com/openai/codex"));
        assert!(!is_allowed_repository_url("http://github.com/openai/codex"));
        assert!(!is_allowed_repository_url(
            "https://github.com/openai/codex/issues"
        ));
        assert!(!is_allowed_repository_url(
            "https://github.com/openai/codex?tab=readme"
        ));
        assert!(!is_allowed_repository_url(
            "https://example.com/openai/codex"
        ));
    }

    #[test]
    fn readme_404_is_a_complete_missing_result() {
        assert!(!classify_readme_status(StatusCode::NOT_FOUND).unwrap());
        assert!(classify_readme_status(StatusCode::OK).unwrap());
        assert_eq!(
            classify_readme_status(StatusCode::TOO_MANY_REQUESTS).unwrap_err(),
            "GitHub README 请求失败：HTTP 429"
        );
    }

    #[test]
    fn github_requests_use_fixed_headers() {
        let client = request_client().unwrap();
        let trending = trending_request(&client, "weekly").unwrap();
        let readme = readme_request(&client, "openai", "codex").unwrap();

        assert_eq!(
            trending
                .headers()
                .get(header::USER_AGENT)
                .and_then(|value| value.to_str().ok()),
            Some(GITHUB_USER_AGENT)
        );
        assert_eq!(
            readme
                .headers()
                .get(header::ACCEPT)
                .and_then(|value| value.to_str().ok()),
            Some("application/vnd.github.raw+json")
        );
    }

    #[test]
    fn deepseek_request_is_fixed_and_keeps_key_out_of_body() {
        let client = request_client().unwrap();
        let request = deepseek_request(
            &client,
            "test-deepseek-key",
            &[input(
                "openai/codex",
                "trending-description",
                "A coding agent.",
            )],
        )
        .unwrap();
        let authorization = request
            .headers()
            .get(header::AUTHORIZATION)
            .and_then(|value| value.to_str().ok());
        let body = request.body().and_then(|body| body.as_bytes()).unwrap();
        let body_text = std::str::from_utf8(body).unwrap();
        let body_json: Value = serde_json::from_slice(body).unwrap();

        assert_eq!(request.url().as_str(), DEEPSEEK_URL);
        assert_eq!(authorization, Some("Bearer test-deepseek-key"));
        assert_eq!(body_json["model"], "deepseek-v4-flash");
        assert_eq!(body_json["thinking"]["type"], "disabled");
        assert_eq!(body_json["response_format"]["type"], "json_object");
        assert_eq!(body_json["max_tokens"], 10_000);
        assert_eq!(body_json["stream"], false);
        assert!(!body_text.contains("test-deepseek-key"));
    }

    #[test]
    fn deepseek_request_rejects_invalid_inputs_without_leaking_key() {
        let client = request_client().unwrap();
        let valid = input("openai/codex", "readme", "Project overview.");

        assert!(deepseek_request(&client, "", std::slice::from_ref(&valid)).is_err());
        assert!(deepseek_request(&client, "secret-key", &[]).is_err());
        assert!(deepseek_request(&client, "secret-key", &vec![valid.clone(); 101]).is_err());
        assert!(deepseek_request(
            &client,
            "secret-key",
            &[input("openai/codex", "readme", &"a".repeat(6001))],
        )
        .is_err());
        let error = deepseek_request(
            &client,
            "secret-key",
            &[input("openai/codex", "unknown", "Project overview.")],
        )
        .unwrap_err();
        assert!(!error.contains("secret-key"));
    }

    #[test]
    fn deepseek_content_requires_first_non_empty_choice() {
        let payload = serde_json::json!({
            "choices": [{ "message": { "content": "  {\"items\":[]}  " } }]
        });

        assert_eq!(extract_deepseek_content(payload).unwrap(), "{\"items\":[]}");
        assert!(extract_deepseek_content(serde_json::json!({ "choices": [] })).is_err());
    }
}
