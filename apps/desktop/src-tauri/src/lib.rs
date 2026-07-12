use reqwest::{header::USER_AGENT, StatusCode, Url};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

const AIHOT_BASE_URL: &str = "https://aihot.virxact.com";
const AIHOT_USER_AGENT: &str = "pwc-ai-news/0.1 (+https://aihot.virxact.com/)";

fn data_file_path_from_dir(dir: PathBuf) -> Result<PathBuf, String> {
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join("app-state.json"))
}

fn data_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| error.to_string())?;
    data_file_path_from_dir(dir)
}

fn load_app_state_from_path(path: &Path) -> Result<Option<String>, String> {
    if !path.exists() {
        return Ok(None);
    }
    fs::read_to_string(path)
        .map(Some)
        .map_err(|error| error.to_string())
}

fn temporary_data_file_path(path: &Path) -> PathBuf {
    path.with_extension("json.tmp")
}

fn save_app_state_to_path(path: &Path, state_json: &str) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    let temp_path = temporary_data_file_path(path);
    let mut temp_file = fs::File::create(&temp_path).map_err(|error| error.to_string())?;
    temp_file
        .write_all(state_json.as_bytes())
        .map_err(|error| error.to_string())?;
    temp_file.sync_all().map_err(|error| error.to_string())?;
    fs::rename(&temp_path, path).map_err(|error| error.to_string())
}

fn selected_items_url(since: &str, take: u16) -> Result<Url, String> {
    if take == 0 || take > 100 {
        return Err("AIHot take 必须在 1 到 100 之间".to_string());
    }

    let mut url = Url::parse(&format!("{AIHOT_BASE_URL}/api/public/items"))
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("mode", "selected")
        .append_pair("since", since)
        .append_pair("take", &take.to_string());
    Ok(url)
}

fn hot_topics_url() -> Result<Url, String> {
    Url::parse(&format!("{AIHOT_BASE_URL}/api/public/hot-topics"))
        .map_err(|error| error.to_string())
}

fn aihot_get_request(client: &reqwest::Client, url: Url) -> Result<reqwest::Request, String> {
    client
        .get(url)
        .header(USER_AGENT, AIHOT_USER_AGENT)
        .build()
        .map_err(|error| error.to_string())
}

fn ensure_aihot_success(status: StatusCode) -> Result<(), String> {
    if status.is_success() {
        return Ok(());
    }

    Err(format!("AIHot 请求失败：HTTP {}", status.as_u16()))
}

async fn fetch_aihot_url(url: Url) -> Result<String, String> {
    let client = reqwest::Client::new();
    let request = aihot_get_request(&client, url)?;
    let response = client
        .execute(request)
        .await
        .map_err(|error| error.to_string())?;
    ensure_aihot_success(response.status())?;
    response.text().await.map_err(|error| error.to_string())
}

#[tauri::command]
fn get_data_file_path(app: AppHandle) -> Result<String, String> {
    data_file_path(&app).map(|path| path.to_string_lossy().to_string())
}

#[tauri::command]
fn load_app_state(app: AppHandle) -> Result<Option<String>, String> {
    let path = data_file_path(&app)?;
    load_app_state_from_path(&path)
}

#[tauri::command]
fn save_app_state(app: AppHandle, state_json: String) -> Result<(), String> {
    let path = data_file_path(&app)?;
    save_app_state_to_path(&path, &state_json)
}

#[tauri::command]
async fn fetch_aihot_selected_items(since: String, take: u16) -> Result<String, String> {
    fetch_aihot_url(selected_items_url(&since, take)?).await
}

#[tauri::command]
async fn fetch_aihot_hot_topics() -> Result<String, String> {
    fetch_aihot_url(hot_topics_url()?).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .invoke_handler(tauri::generate_handler![
            get_data_file_path,
            load_app_state,
            save_app_state,
            fetch_aihot_selected_items,
            fetch_aihot_hot_topics
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用失败");
}

#[cfg(test)]
mod tests {
    use super::{
        aihot_get_request, data_file_path_from_dir, ensure_aihot_success, load_app_state_from_path,
        save_app_state_to_path, selected_items_url, temporary_data_file_path, AIHOT_USER_AGENT,
    };
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static TEST_DIR_SEQUENCE: AtomicU64 = AtomicU64::new(0);

    fn unique_test_dir() -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("系统时间应晚于 Unix epoch")
            .as_nanos();
        let sequence = TEST_DIR_SEQUENCE.fetch_add(1, Ordering::Relaxed);
        std::env::temp_dir().join(format!(
            "personal-work-console-task4-{}-{}-{}",
            std::process::id(),
            nanos,
            sequence
        ))
    }

    #[test]
    fn load_returns_none_when_state_file_missing() {
        let dir = unique_test_dir();
        let path = data_file_path_from_dir(dir.clone()).expect("应生成数据文件路径");

        let loaded = load_app_state_from_path(&path).expect("读取缺失文件不应报错");

        assert_eq!(loaded, None);

        if dir.exists() {
            fs::remove_dir_all(dir).expect("应清理测试目录");
        }
    }

    #[test]
    fn save_creates_parent_directory_and_load_reads_saved_content() {
        let dir = unique_test_dir();
        let path = data_file_path_from_dir(dir.clone()).expect("应生成数据文件路径");
        let state_json = r#"{"workspace":{"id":"main"}}"#;

        save_app_state_to_path(&path, state_json).expect("应写入状态文件");

        assert!(dir.exists(), "写入前应创建父目录");
        assert!(path.exists(), "状态文件应存在");
        assert_eq!(
            fs::read_to_string(&path).expect("应读取状态文件"),
            state_json
        );
        assert_eq!(
            load_app_state_from_path(&path).expect("应读回已保存状态"),
            Some(state_json.to_string())
        );
        let temp_path = path.with_extension("json.tmp");
        assert!(!temp_path.exists(), "成功替换后不应留下临时文件");

        fs::remove_dir_all(dir).expect("应清理测试目录");
    }

    #[test]
    fn temporary_state_file_uses_json_tmp_extension() {
        let path = PathBuf::from("/tmp/app-state.json");
        assert_eq!(
            temporary_data_file_path(&path),
            PathBuf::from("/tmp/app-state.json.tmp")
        );
    }

    #[test]
    fn data_file_name_is_app_state_json() {
        let dir = unique_test_dir();
        let path = data_file_path_from_dir(dir.clone()).expect("应生成数据文件路径");

        assert_eq!(
            path.file_name().and_then(|name| name.to_str()),
            Some("app-state.json")
        );

        if dir.exists() {
            fs::remove_dir_all(dir).expect("应清理测试目录");
        }
    }

    #[test]
    fn selected_items_url_contains_fixed_mode_since_and_take() {
        let url =
            selected_items_url("2026-07-10T16:00:00.000Z", 100).expect("应构造 selected items URL");

        assert_eq!(url.as_str(), "https://aihot.virxact.com/api/public/items?mode=selected&since=2026-07-10T16%3A00%3A00.000Z&take=100");
    }

    #[test]
    fn selected_items_url_rejects_zero_take() {
        let error =
            selected_items_url("2026-07-10T16:00:00.000Z", 0).expect_err("take 为 0 时应失败");

        assert_eq!(error, "AIHot take 必须在 1 到 100 之间");
    }

    #[test]
    fn aihot_request_uses_declared_user_agent() {
        let client = reqwest::Client::new();
        let url = reqwest::Url::parse("https://aihot.virxact.com/api/public/hot-topics")
            .expect("测试 URL 应合法");
        let request = aihot_get_request(&client, url).expect("应构造请求");

        assert_eq!(
            request
                .headers()
                .get(reqwest::header::USER_AGENT)
                .and_then(|value| value.to_str().ok()),
            Some(AIHOT_USER_AGENT)
        );
    }

    #[test]
    fn non_success_status_maps_to_short_error() {
        let error = ensure_aihot_success(reqwest::StatusCode::TOO_MANY_REQUESTS)
            .expect_err("429 应被映射为错误");

        assert_eq!(error, "AIHot 请求失败：HTTP 429");
    }
}
