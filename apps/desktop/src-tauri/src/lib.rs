use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

mod health_scheduler;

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
            get_data_file_path,
            load_app_state,
            save_app_state,
            sync_health_reminder_rules,
            sync_health_reminder_window_state,
            take_health_reminder_runtime_snapshot
        ])
        .run(tauri::generate_context!())
        .expect("运行 Tauri 应用失败");
}

#[cfg(test)]
mod tests {
    use super::{
        data_file_path_from_dir, load_app_state_from_path, save_app_state_to_path,
        temporary_data_file_path,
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
}
