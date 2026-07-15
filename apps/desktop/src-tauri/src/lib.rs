use reqwest::{header::USER_AGENT, StatusCode, Url};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::{AppHandle, Manager};

mod github_trending;
mod health_scheduler;

use github_trending::{
    fetch_github_readme, fetch_github_trending, open_github_repository_url,
    translate_github_summaries,
};

const AIHOT_BASE_URL: &str = "https://aihot.virxact.com";
const AIHOT_USER_AGENT: &str = "pwc-ai-news/0.1 (+https://aihot.virxact.com/)";
const AIHOT_REQUEST_TIMEOUT_SECS: u64 = 10;

const LEGACY_BUNDLE_IDENTIFIER: &str = "com.personalworkconsole.desktop";
const STATE_FILE_NAME: &str = "app-state.json";

fn data_file_path_from_dir(dir: PathBuf) -> Result<PathBuf, String> {
    fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    Ok(dir.join(STATE_FILE_NAME))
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

fn legacy_data_file_path(current_path: &Path) -> Option<PathBuf> {
    let app_data_root = current_path.parent()?.parent()?;
    Some(
        app_data_root
            .join(LEGACY_BUNDLE_IDENTIFIER)
            .join(STATE_FILE_NAME),
    )
}

fn migrate_legacy_app_state_if_needed(
    current_path: &Path,
    legacy_path: &Path,
) -> Result<(), String> {
    if current_path.exists() || !legacy_path.exists() {
        return Ok(());
    }

    if let Some(parent) = current_path.parent() {
        fs::create_dir_all(parent).map_err(|error| error.to_string())?;
    }

    fs::copy(legacy_path, current_path)
        .map(|_| ())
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

fn selected_items_url(since: &str, take: u16, cursor: Option<&str>) -> Result<Url, String> {
    if take == 0 || take > 100 {
        return Err("AIHot take 必须在 1 到 100 之间".to_string());
    }

    let mut url = Url::parse(&format!("{AIHOT_BASE_URL}/api/public/items"))
        .map_err(|error| error.to_string())?;
    {
        let mut query = url.query_pairs_mut();
        query
            .append_pair("mode", "selected")
            .append_pair("since", since)
            .append_pair("take", &take.to_string());
        if let Some(cursor) = cursor.filter(|value| !value.is_empty()) {
            query.append_pair("cursor", cursor);
        }
    }
    Ok(url)
}

fn aihot_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(AIHOT_REQUEST_TIMEOUT_SECS))
        .build()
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

fn is_allowed_aihot_url(url: &str) -> bool {
    Url::parse(url)
        .map(|parsed| parsed.scheme() == "https" && parsed.host_str() == Some("aihot.virxact.com"))
        .unwrap_or(false)
}

pub(crate) fn open_url_with_system_command(url: &str, failure_message: &str) -> Result<(), String> {
    let status = if cfg!(target_os = "macos") {
        Command::new("open").arg(url).status()
    } else if cfg!(target_os = "linux") {
        Command::new("xdg-open").arg(url).status()
    } else if cfg!(target_os = "windows") {
        Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .status()
    } else {
        return Err("当前平台不支持打开外部链接".to_string());
    }
    .map_err(|error| error.to_string())?;

    if status.success() {
        Ok(())
    } else {
        Err(failure_message.to_string())
    }
}

async fn fetch_aihot_url(url: Url) -> Result<String, String> {
    let client = aihot_client()?;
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
    if let Some(legacy_path) = legacy_data_file_path(&path) {
        migrate_legacy_app_state_if_needed(&path, &legacy_path)?;
    }
    load_app_state_from_path(&path)
}

#[tauri::command]
fn save_app_state(app: AppHandle, state_json: String) -> Result<(), String> {
    let path = data_file_path(&app)?;
    save_app_state_to_path(&path, &state_json)
}

#[tauri::command]
async fn fetch_aihot_selected_items(
    since: String,
    take: u16,
    cursor: Option<String>,
) -> Result<String, String> {
    fetch_aihot_url(selected_items_url(&since, take, cursor.as_deref())?).await
}

#[tauri::command]
fn open_aihot_url(url: String) -> Result<(), String> {
    if !is_allowed_aihot_url(&url) {
        return Err("只允许打开 AIHot 站内链接".to_string());
    }

    open_url_with_system_command(&url, "打开 AIHot 链接失败")
}

#[tauri::command]
fn sync_health_reminder_rules(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
    version: u64,
    rules_json: String,
) -> Result<(), String> {
    scheduler.sync_rules_json(version, &rules_json)
}

#[tauri::command]
fn take_health_reminder_runtime_snapshot(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
) -> Result<health_scheduler::HealthReminderRuntimeSnapshot, String> {
    scheduler.take_snapshot()
}

#[tauri::command]
fn clear_health_reminder_runtime_error(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
) -> Result<(), String> {
    scheduler.clear_runtime_error()
}

#[tauri::command]
fn sync_health_reminder_window_state(
    scheduler: tauri::State<'_, health_scheduler::SchedulerHandle>,
    foreground_visible: bool,
) -> Result<(), String> {
    scheduler.sync_foreground_visible(foreground_visible)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .setup(|app| {
            let scheduler = health_scheduler::start(app.handle().clone());
            app.manage(scheduler);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            clear_health_reminder_runtime_error,
            fetch_aihot_selected_items,
            fetch_github_readme,
            fetch_github_trending,
            get_data_file_path,
            load_app_state,
            open_aihot_url,
            open_github_repository_url,
            save_app_state,
            sync_health_reminder_rules,
            sync_health_reminder_window_state,
            take_health_reminder_runtime_snapshot,
            translate_github_summaries
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用失败");
}

#[cfg(test)]
mod tests {
    use super::{
        aihot_client, aihot_get_request, data_file_path_from_dir, ensure_aihot_success,
        is_allowed_aihot_url, legacy_data_file_path, load_app_state_from_path,
        migrate_legacy_app_state_if_needed, save_app_state_to_path, selected_items_url,
        temporary_data_file_path, AIHOT_REQUEST_TIMEOUT_SECS, AIHOT_USER_AGENT,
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
        let url = selected_items_url("2026-07-10T16:00:00.000Z", 100, None)
            .expect("应构造 selected items URL");

        assert_eq!(url.as_str(), "https://aihot.virxact.com/api/public/items?mode=selected&since=2026-07-10T16%3A00%3A00.000Z&take=100");
    }

    #[test]
    fn selected_items_url_appends_opaque_cursor() {
        let url = selected_items_url("2026-07-06T16:00:00.000Z", 100, Some("opaque+/="))
            .expect("应构造带 cursor 的 selected items URL");

        assert_eq!(
            url.as_str(),
            "https://aihot.virxact.com/api/public/items?mode=selected&since=2026-07-06T16%3A00%3A00.000Z&take=100&cursor=opaque%2B%2F%3D",
        );
    }

    #[test]
    fn selected_items_url_rejects_zero_take() {
        let error = selected_items_url("2026-07-10T16:00:00.000Z", 0, None)
            .expect_err("take 为 0 时应失败");

        assert_eq!(error, "AIHot take 必须在 1 到 100 之间");
    }

    #[test]
    fn aihot_request_uses_declared_user_agent() {
        let client = aihot_client().expect("应构造 AIHot client");
        let url = reqwest::Url::parse("https://aihot.virxact.com/api/public/items")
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
    fn legacy_state_path_uses_old_identifier_next_to_current_identifier() {
        let current = PathBuf::from("/tmp/app-data/com.peanutdesktop.desktop/app-state.json");

        let legacy = legacy_data_file_path(&current).expect("应推导旧状态路径");

        assert_eq!(
            legacy,
            PathBuf::from("/tmp/app-data/com.personalworkconsole.desktop/app-state.json")
        );
    }

    #[test]
    fn aihot_client_uses_fixed_timeout() {
        assert_eq!(AIHOT_REQUEST_TIMEOUT_SECS, 10);
        assert!(aihot_client().is_ok(), "应能构造带 timeout 的 AIHot client");
    }

    #[test]
    fn aihot_open_url_allows_only_aihot_https_urls() {
        assert!(is_allowed_aihot_url(
            "https://aihot.virxact.com/items/hot-1"
        ));
        assert!(is_allowed_aihot_url("https://aihot.virxact.com/"));

        assert!(!is_allowed_aihot_url(
            "http://aihot.virxact.com/items/hot-1"
        ));
        assert!(!is_allowed_aihot_url("https://example.com/items/hot-1"));
        assert!(!is_allowed_aihot_url("not-a-url"));
    }

    #[test]
    fn non_success_status_maps_to_short_error() {
        let error = ensure_aihot_success(reqwest::StatusCode::TOO_MANY_REQUESTS)
            .expect_err("429 应被映射为错误");

        assert_eq!(error, "AIHot 请求失败：HTTP 429");
    }

    #[test]
    fn migrate_legacy_state_copies_old_state_when_current_missing() {
        let dir = unique_test_dir();
        let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
        let legacy = dir
            .join("com.personalworkconsole.desktop")
            .join("app-state.json");
        fs::create_dir_all(legacy.parent().expect("旧目录应存在")).expect("应创建旧目录");
        fs::write(&legacy, r#"{"workspace":{"id":"main"}}"#).expect("应写入旧状态");

        migrate_legacy_app_state_if_needed(&current, &legacy).expect("应迁移旧状态");

        assert_eq!(
            fs::read_to_string(&current).expect("应读取新状态"),
            r#"{"workspace":{"id":"main"}}"#
        );

        fs::remove_dir_all(dir).expect("应清理测试目录");
    }

    #[test]
    fn migrate_legacy_state_does_not_overwrite_existing_current_state() {
        let dir = unique_test_dir();
        let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
        let legacy = dir
            .join("com.personalworkconsole.desktop")
            .join("app-state.json");
        fs::create_dir_all(current.parent().expect("新目录应存在")).expect("应创建新目录");
        fs::create_dir_all(legacy.parent().expect("旧目录应存在")).expect("应创建旧目录");
        fs::write(&current, r#"{"workspace":{"id":"new"}}"#).expect("应写入新状态");
        fs::write(&legacy, r#"{"workspace":{"id":"old"}}"#).expect("应写入旧状态");

        migrate_legacy_app_state_if_needed(&current, &legacy).expect("迁移应跳过已有新状态");

        assert_eq!(
            fs::read_to_string(&current).expect("应读取新状态"),
            r#"{"workspace":{"id":"new"}}"#
        );

        fs::remove_dir_all(dir).expect("应清理测试目录");
    }

    #[test]
    fn migrate_legacy_state_is_noop_when_legacy_missing() {
        let dir = unique_test_dir();
        let current = dir.join("com.peanutdesktop.desktop").join("app-state.json");
        let legacy = dir
            .join("com.personalworkconsole.desktop")
            .join("app-state.json");

        migrate_legacy_app_state_if_needed(&current, &legacy).expect("旧状态缺失时应静默跳过");

        assert!(!current.exists(), "旧状态缺失时不应创建新状态");

        if dir.exists() {
            fs::remove_dir_all(dir).expect("应清理测试目录");
        }
    }
}
