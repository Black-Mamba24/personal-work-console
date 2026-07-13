use chrono::{DateTime, Duration, Local, LocalResult, NaiveTime, TimeZone, Utc};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::{
    mpsc::{self, RecvTimeoutError},
    Arc, Mutex,
};
use std::thread;
use std::time::Duration as StdDuration;
use tauri::AppHandle;
#[cfg(target_os = "macos")]
use tauri::{path::BaseDirectory, Manager};
#[cfg(not(target_os = "macos"))]
use tauri_plugin_notification::NotificationExt;

const SUSPEND_GAP_SECONDS: i64 = 10;
const NOTIFICATION_ICON_RESOURCE: &str = "peanut-desktop-v2.icns";

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum ReminderMode {
    Interval,
    FixedTime,
}

#[derive(Clone, Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderRule {
    pub id: String,
    pub plugin_instance_id: String,
    pub enabled: bool,
    pub mode: ReminderMode,
    pub title: String,
    pub message: String,
    pub interval_minutes: Option<i64>,
    pub fixed_time: Option<String>,
    pub last_triggered_at: Option<String>,
    pub next_trigger_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderForegroundAlert {
    pub rule_id: String,
    pub title: String,
    pub message: String,
    pub triggered_at: String,
}

#[derive(Default)]
pub(crate) struct SchedulerRuntime {
    pub version: u64,
    pub rules: Vec<HealthReminderRule>,
    pub notifications_sent_delta: u64,
    pub notification_failures_delta: u64,
    pub foreground_visible: bool,
    pub foreground_alerts: Vec<HealthReminderForegroundAlert>,
    pub runtime_error: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct HealthReminderRuntimeSnapshot {
    pub version: u64,
    pub rules: Vec<HealthReminderRule>,
    pub notifications_sent_delta: u64,
    pub notification_failures_delta: u64,
    pub foreground_alerts: Vec<HealthReminderForegroundAlert>,
    pub runtime_error: Option<String>,
}

pub(crate) enum SchedulerCommand {
    Replace {
        version: u64,
        rules: Vec<HealthReminderRule>,
        acknowledged: mpsc::SyncSender<Result<(), String>>,
    },
    ClearError {
        acknowledged: mpsc::SyncSender<Result<(), String>>,
    },
    SetForegroundVisible {
        foreground_visible: bool,
        acknowledged: mpsc::SyncSender<Result<(), String>>,
    },
}

#[derive(Clone)]
pub(crate) struct SchedulerHandle {
    sender: mpsc::Sender<SchedulerCommand>,
    runtime: Arc<Mutex<SchedulerRuntime>>,
}

impl SchedulerHandle {
    pub(crate) fn sync_rules_json(&self, version: u64, rules_json: &str) -> Result<(), String> {
        let rules: Vec<HealthReminderRule> =
            serde_json::from_str(rules_json).map_err(|error| error.to_string())?;
        let now = Utc::now();
        for rule in &rules {
            calculate_next_trigger_at(rule, now)?;
        }
        self.sync_rules(version, rules)
    }

    pub(crate) fn sync_rules(
        &self,
        version: u64,
        rules: Vec<HealthReminderRule>,
    ) -> Result<(), String> {
        let (acknowledged, receiver) = mpsc::sync_channel(1);
        self.sender
            .send(SchedulerCommand::Replace {
                version,
                rules,
                acknowledged,
            })
            .map_err(|_| "提醒调度线程不可用".to_string())?;
        wait_for_acknowledgement(receiver)
    }

    pub(crate) fn take_snapshot(&self) -> Result<HealthReminderRuntimeSnapshot, String> {
        let mut runtime = self
            .runtime
            .lock()
            .map_err(|_| "提醒调度状态不可用".to_string())?;

        Ok(HealthReminderRuntimeSnapshot {
            version: runtime.version,
            rules: runtime.rules.clone(),
            notifications_sent_delta: std::mem::take(&mut runtime.notifications_sent_delta),
            notification_failures_delta: std::mem::take(&mut runtime.notification_failures_delta),
            foreground_alerts: std::mem::take(&mut runtime.foreground_alerts),
            runtime_error: runtime.runtime_error.clone(),
        })
    }

    pub(crate) fn clear_runtime_error(&self) -> Result<(), String> {
        let (acknowledged, receiver) = mpsc::sync_channel(1);
        self.sender
            .send(SchedulerCommand::ClearError { acknowledged })
            .map_err(|_| "提醒调度线程不可用".to_string())?;
        wait_for_acknowledgement(receiver)
    }

    pub(crate) fn sync_foreground_visible(&self, foreground_visible: bool) -> Result<(), String> {
        let (acknowledged, receiver) = mpsc::sync_channel(1);
        self.sender
            .send(SchedulerCommand::SetForegroundVisible {
                foreground_visible,
                acknowledged,
            })
            .map_err(|_| "提醒调度线程不可用".to_string())?;
        wait_for_acknowledgement(receiver)
    }
}

fn wait_for_acknowledgement(receiver: mpsc::Receiver<Result<(), String>>) -> Result<(), String> {
    receiver
        .recv_timeout(StdDuration::from_secs(2))
        .map_err(|_| "提醒调度线程无响应".to_string())?
}

pub(crate) fn process_command(runtime: &mut SchedulerRuntime, command: SchedulerCommand) {
    match command {
        SchedulerCommand::Replace {
            version,
            rules,
            acknowledged,
        } => {
            runtime.version = version;
            runtime.rules = normalize_replaced_rules(rules, Utc::now());
            let _ = acknowledged.send(Ok(()));
        }
        SchedulerCommand::ClearError { acknowledged } => {
            runtime.runtime_error = None;
            let _ = acknowledged.send(Ok(()));
        }
        SchedulerCommand::SetForegroundVisible {
            foreground_visible,
            acknowledged,
        } => {
            runtime.foreground_visible = foreground_visible;
            let _ = acknowledged.send(Ok(()));
        }
    }
}

pub(crate) fn start(app: AppHandle) -> SchedulerHandle {
    let (sender, receiver) = mpsc::channel();
    let runtime = Arc::new(Mutex::new(SchedulerRuntime::default()));
    let thread_runtime = Arc::clone(&runtime);

    thread::spawn(move || run_scheduler_loop(app, receiver, thread_runtime));

    SchedulerHandle { sender, runtime }
}

fn run_scheduler_loop(
    app: AppHandle,
    receiver: mpsc::Receiver<SchedulerCommand>,
    runtime: Arc<Mutex<SchedulerRuntime>>,
) {
    let mut previous_check_at = Utc::now();

    loop {
        match receiver.recv_timeout(StdDuration::from_secs(1)) {
            Ok(command) => {
                if !process_received_commands(&runtime, command, &receiver) {
                    break;
                }
            }
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }

        let now = Utc::now();
        let mut scheduler_runtime = match runtime.lock() {
            Ok(runtime) => runtime,
            Err(_) => break,
        };

        advance_runtime(&mut scheduler_runtime, previous_check_at, now, |rule| {
            send_notification(&app, rule)
        });
        previous_check_at = now;
    }
}

fn process_received_commands(
    runtime: &Arc<Mutex<SchedulerRuntime>>,
    command: SchedulerCommand,
    receiver: &mpsc::Receiver<SchedulerCommand>,
) -> bool {
    let mut scheduler_runtime = match runtime.lock() {
        Ok(runtime) => runtime,
        Err(_) => return false,
    };

    process_command(&mut scheduler_runtime, command);
    while let Ok(command) = receiver.try_recv() {
        process_command(&mut scheduler_runtime, command);
    }

    true
}

fn notification_icon_path(resource_dir: &Path) -> PathBuf {
    resource_dir.join(NOTIFICATION_ICON_RESOURCE)
}

#[cfg(target_os = "macos")]
fn resolve_notification_icon_path(app: &AppHandle) -> Result<PathBuf, String> {
    let resource_dir = app
        .path()
        .resolve("", BaseDirectory::Resource)
        .map_err(|error| error.to_string())?;
    let icon_path = notification_icon_path(&resource_dir);

    if icon_path.exists() {
        Ok(icon_path)
    } else {
        Err(format!(
            "通知图标资源不存在: {}",
            icon_path.to_string_lossy()
        ))
    }
}

#[cfg(target_os = "macos")]
fn ensure_macos_notification_application(app: &AppHandle) -> Result<(), String> {
    match mac_notification_sys::set_application(&app.config().identifier) {
        Ok(()) => Ok(()),
        Err(mac_notification_sys::error::Error::Application(
            mac_notification_sys::error::ApplicationError::AlreadySet(_),
        )) => Ok(()),
        Err(error) => Err(error.to_string()),
    }
}

#[cfg(target_os = "macos")]
fn send_notification(app: &AppHandle, rule: &HealthReminderRule) -> Result<(), String> {
    ensure_macos_notification_application(app)?;

    let icon_path = resolve_notification_icon_path(app)?;
    let icon_path = icon_path.to_string_lossy().into_owned();
    let mut notification = mac_notification_sys::Notification::new();
    notification
        .title(&rule.title)
        .message(&rule.message)
        .app_icon(&icon_path);

    notification
        .send()
        .map(|_| ())
        .map_err(|error| error.to_string())
}

#[cfg(not(target_os = "macos"))]
fn send_notification(app: &AppHandle, rule: &HealthReminderRule) -> Result<(), String> {
    app.notification()
        .builder()
        .title(rule.title.clone())
        .body(rule.message.clone())
        .show()
        .map_err(|error| error.to_string())
}

pub(crate) fn format_utc(value: DateTime<Utc>) -> String {
    value.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}

fn is_due(rule: &HealthReminderRule, now: DateTime<Utc>) -> bool {
    rule.enabled
        && rule
            .next_trigger_at
            .as_deref()
            .and_then(|value| {
                DateTime::parse_from_rfc3339(value)
                    .ok()
                    .map(|time| time.with_timezone(&Utc) <= now)
            })
            .unwrap_or(false)
}

fn normalize_replaced_rules(
    mut rules: Vec<HealthReminderRule>,
    now: DateTime<Utc>,
) -> Vec<HealthReminderRule> {
    let now_iso = format_utc(now);

    for rule in &mut rules {
        if !is_due(rule, now) {
            continue;
        }

        if let Ok(next_trigger_at) = calculate_next_trigger_at(rule, now) {
            rule.next_trigger_at = next_trigger_at;
            rule.updated_at = now_iso.clone();
        }
    }

    rules
}

pub(crate) fn select_future_local_candidate<Tz: TimeZone>(
    result: LocalResult<DateTime<Tz>>,
    now: DateTime<Utc>,
) -> Option<DateTime<Utc>> {
    fn future_utc<Tz: TimeZone>(
        candidate: DateTime<Tz>,
        now: DateTime<Utc>,
    ) -> Option<DateTime<Utc>> {
        let utc = candidate.with_timezone(&Utc);
        (utc > now).then_some(utc)
    }

    match result {
        LocalResult::Single(candidate) => future_utc(candidate, now),
        LocalResult::Ambiguous(first, second) => {
            let first = future_utc(first, now);
            let second = future_utc(second, now);
            match (first, second) {
                (Some(first), Some(second)) => Some(first.min(second)),
                (Some(first), None) => Some(first),
                (None, Some(second)) => Some(second),
                (None, None) => None,
            }
        }
        LocalResult::None => None,
    }
}

pub(crate) fn calculate_next_trigger_at(
    rule: &HealthReminderRule,
    now: DateTime<Utc>,
) -> Result<Option<String>, String> {
    if !rule.enabled {
        return Ok(None);
    }

    match rule.mode {
        ReminderMode::Interval => {
            let interval_minutes = rule
                .interval_minutes
                .filter(|interval_minutes| *interval_minutes > 0)
                .ok_or_else(|| "间隔分钟数必须是正整数".to_string())?;
            Ok(Some(format_utc(now + Duration::minutes(interval_minutes))))
        }
        ReminderMode::FixedTime => {
            let fixed_time = rule
                .fixed_time
                .as_deref()
                .ok_or_else(|| "固定时间必须是合法的 HH:mm".to_string())?;
            let parsed_time = NaiveTime::parse_from_str(fixed_time, "%H:%M")
                .map_err(|_| "固定时间必须是合法的 HH:mm".to_string())?;
            let start_date = now.with_timezone(&Local).date_naive();

            for day_offset in 0..=3 {
                let local_date = start_date + Duration::days(day_offset);
                let local_datetime = local_date.and_time(parsed_time);
                if let Some(next) =
                    select_future_local_candidate(Local.from_local_datetime(&local_datetime), now)
                {
                    return Ok(Some(format_utc(next)));
                }
            }

            Err("无法计算下一次固定提醒时间".to_string())
        }
    }
}

pub(crate) fn advance_runtime<F>(
    runtime: &mut SchedulerRuntime,
    previous_check_at: DateTime<Utc>,
    now: DateTime<Utc>,
    mut send: F,
) where
    F: FnMut(&HealthReminderRule) -> Result<(), String>,
{
    let is_after_suspend =
        now.signed_duration_since(previous_check_at).num_seconds() > SUSPEND_GAP_SECONDS;
    let now_iso = format_utc(now);
    let mut encountered_failure = false;

    for rule in &mut runtime.rules {
        if !is_due(rule, now) {
            continue;
        }

        let next_trigger_at = match calculate_next_trigger_at(rule, now) {
            Ok(next_trigger_at) => next_trigger_at,
            Err(error) => {
                runtime.notification_failures_delta += 1;
                runtime.runtime_error = Some(error);
                encountered_failure = true;
                continue;
            }
        };

        rule.next_trigger_at = next_trigger_at;
        rule.updated_at = now_iso.clone();

        if is_after_suspend {
            continue;
        }

        if runtime.foreground_visible {
            runtime.notifications_sent_delta += 1;
            if !encountered_failure {
                runtime.runtime_error = None;
            }
            runtime
                .foreground_alerts
                .push(HealthReminderForegroundAlert {
                    rule_id: rule.id.clone(),
                    title: rule.title.clone(),
                    message: rule.message.clone(),
                    triggered_at: now_iso.clone(),
                });
            rule.last_triggered_at = Some(now_iso.clone());
            continue;
        }

        match send(rule) {
            Ok(()) => {
                runtime.notifications_sent_delta += 1;
                if !encountered_failure {
                    runtime.runtime_error = None;
                }
            }
            Err(error) => {
                runtime.notification_failures_delta += 1;
                runtime.runtime_error = Some(error);
                encountered_failure = true;
            }
        }

        rule.last_triggered_at = Some(now_iso.clone());
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::{DateTime, Utc};
    use std::path::PathBuf;

    fn parse(value: &str) -> DateTime<Utc> {
        DateTime::parse_from_rfc3339(value)
            .unwrap()
            .with_timezone(&Utc)
    }

    fn interval_rule(next_trigger_at: &str) -> HealthReminderRule {
        HealthReminderRule {
            id: "rule-1".into(),
            plugin_instance_id: "health-reminder-main".into(),
            enabled: true,
            mode: ReminderMode::Interval,
            title: "站起来".into(),
            message: "喝水走动".into(),
            interval_minutes: Some(1),
            fixed_time: None,
            last_triggered_at: None,
            next_trigger_at: Some(next_trigger_at.into()),
            created_at: "2026-07-11T09:00:00.000Z".into(),
            updated_at: "2026-07-11T09:00:00.000Z".into(),
        }
    }

    fn runtime_with(rule: HealthReminderRule) -> SchedulerRuntime {
        SchedulerRuntime {
            version: 1,
            rules: vec![rule],
            ..Default::default()
        }
    }

    #[test]
    fn due_interval_rule_sends_once_and_moves_forward() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
        let mut sent = Vec::new();

        advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |rule| {
            sent.push(rule.id.clone());
            Ok(())
        });

        assert_eq!(sent, ["rule-1"]);
        assert_eq!(runtime.version, 1);
        assert_eq!(runtime.notifications_sent_delta, 1);
        assert_eq!(
            runtime.rules[0].last_triggered_at.as_deref(),
            Some("2026-07-11T10:00:00.000Z")
        );
        assert_eq!(
            runtime.rules[0].next_trigger_at.as_deref(),
            Some("2026-07-11T10:01:00.000Z")
        );
    }

    #[test]
    fn foreground_due_rule_records_alert_without_system_notification() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
        runtime.foreground_visible = true;
        let mut send_count = 0;

        advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| {
            send_count += 1;
            Ok(())
        });

        assert_eq!(send_count, 0);
        assert_eq!(runtime.notifications_sent_delta, 1);
        assert_eq!(runtime.foreground_alerts.len(), 1);
        assert_eq!(runtime.foreground_alerts[0].title, "站起来");
        assert_eq!(runtime.foreground_alerts[0].message, "喝水走动");
    }

    #[test]
    fn background_due_rule_uses_system_notification_without_foreground_alert() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));
        runtime.foreground_visible = false;
        let mut send_count = 0;

        advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| {
            send_count += 1;
            Ok(())
        });

        assert_eq!(send_count, 1);
        assert_eq!(runtime.foreground_alerts.len(), 0);
    }

    #[test]
    fn notification_icon_uses_versioned_bundle_resource() {
        let resource_dir = PathBuf::from("/Applications/花生桌面.app/Contents/Resources");

        assert_eq!(
            notification_icon_path(&resource_dir),
            resource_dir.join("peanut-desktop-v2.icns")
        );
    }

    #[test]
    fn wake_after_gap_skips_missed_notification() {
        let now = parse("2026-07-11T10:05:00Z");
        let mut runtime = runtime_with(interval_rule("2026-07-11T10:01:00Z"));
        let mut send_count = 0;

        advance_runtime(&mut runtime, parse("2026-07-11T10:00:00Z"), now, |_| {
            send_count += 1;
            Ok(())
        });

        assert_eq!(send_count, 0);
        assert_eq!(runtime.rules[0].last_triggered_at, None);
        assert_eq!(
            runtime.rules[0].next_trigger_at.as_deref(),
            Some("2026-07-11T10:06:00.000Z")
        );
    }

    #[test]
    fn failed_send_is_counted_and_still_moves_forward() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut runtime = runtime_with(interval_rule("2026-07-11T09:59:59Z"));

        advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |_| {
            Err("denied".into())
        });

        assert_eq!(runtime.notification_failures_delta, 1);
        assert_eq!(runtime.runtime_error.as_deref(), Some("denied"));
        assert_eq!(
            runtime.rules[0].next_trigger_at.as_deref(),
            Some("2026-07-11T10:01:00.000Z")
        );
    }

    #[test]
    fn due_rules_are_independent_and_disabled_rules_do_not_send() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut second = interval_rule("2026-07-11T09:59:59Z");
        second.id = "rule-2".into();
        let mut disabled = interval_rule("2026-07-11T09:59:59Z");
        disabled.id = "rule-3".into();
        disabled.enabled = false;
        let mut runtime = SchedulerRuntime {
            version: 1,
            rules: vec![interval_rule("2026-07-11T09:59:59Z"), second, disabled],
            ..Default::default()
        };
        let mut attempted = Vec::new();

        advance_runtime(&mut runtime, parse("2026-07-11T09:59:59Z"), now, |rule| {
            attempted.push(rule.id.clone());
            if rule.id == "rule-1" {
                Err("first failed".into())
            } else {
                Ok(())
            }
        });

        assert_eq!(attempted, ["rule-1", "rule-2"]);
        assert_eq!(
            (
                runtime.notifications_sent_delta,
                runtime.notification_failures_delta
            ),
            (1, 1)
        );
    }

    #[test]
    fn invalid_schedule_is_rejected() {
        let now = parse("2026-07-11T10:00:00Z");
        let mut invalid_interval = interval_rule("2026-07-11T10:01:00Z");
        invalid_interval.interval_minutes = Some(0);
        assert!(calculate_next_trigger_at(&invalid_interval, now).is_err());

        invalid_interval.mode = ReminderMode::FixedTime;
        invalid_interval.interval_minutes = None;
        invalid_interval.fixed_time = Some("25:99".into());
        assert!(calculate_next_trigger_at(&invalid_interval, now).is_err());
    }

    #[test]
    fn fixed_time_result_is_strictly_in_the_future() {
        use chrono::Timelike;

        let now = Utc::now();
        let local_now = now.with_timezone(&chrono::Local);
        let mut rule = interval_rule(&format_utc(now));
        rule.mode = ReminderMode::FixedTime;
        rule.interval_minutes = None;
        rule.fixed_time = Some(format!("{:02}:{:02}", local_now.hour(), local_now.minute()));

        let next = parse(&calculate_next_trigger_at(&rule, now).unwrap().unwrap());

        assert!(next > now);
        assert_eq!(
            next.with_timezone(&chrono::Local).time().hour(),
            local_now.hour()
        );
        assert_eq!(
            next.with_timezone(&chrono::Local).time().minute(),
            local_now.minute()
        );
    }

    #[test]
    fn local_time_candidate_handles_missing_and_ambiguous_times() {
        use chrono::{FixedOffset, LocalResult, TimeZone};

        let now = parse("2026-11-01T05:30:00Z");
        assert!(select_future_local_candidate::<FixedOffset>(LocalResult::None, now).is_none());

        let offset = FixedOffset::east_opt(0).unwrap();
        let first = offset
            .with_ymd_and_hms(2026, 11, 1, 5, 0, 0)
            .single()
            .unwrap();
        let second = offset
            .with_ymd_and_hms(2026, 11, 1, 6, 0, 0)
            .single()
            .unwrap();

        assert_eq!(
            select_future_local_candidate(LocalResult::Ambiguous(first, second), now),
            Some(second.with_timezone(&Utc)),
        );
    }

    fn test_handle(mut runtime: SchedulerRuntime) -> SchedulerHandle {
        let (sender, _receiver) = std::sync::mpsc::channel();
        runtime.version = 1;
        SchedulerHandle {
            sender,
            runtime: std::sync::Arc::new(std::sync::Mutex::new(runtime)),
        }
    }

    fn runtime_with_counters(sent: u64, failed: u64) -> SchedulerRuntime {
        SchedulerRuntime {
            version: 1,
            notifications_sent_delta: sent,
            notification_failures_delta: failed,
            ..Default::default()
        }
    }

    #[test]
    fn taking_snapshot_consumes_diagnostics_once() {
        let handle = test_handle(runtime_with_counters(2, 1));

        let first = handle.take_snapshot().expect("首次快照应成功");
        let second = handle.take_snapshot().expect("第二次快照应成功");

        assert_eq!(
            (
                first.notifications_sent_delta,
                first.notification_failures_delta
            ),
            (2, 1)
        );
        assert_eq!(
            (
                second.notifications_sent_delta,
                second.notification_failures_delta
            ),
            (0, 0)
        );
    }

    #[test]
    fn taking_snapshot_consumes_foreground_alerts_once() {
        let mut runtime = runtime_with(interval_rule("2026-07-11T10:01:00Z"));
        runtime
            .foreground_alerts
            .push(HealthReminderForegroundAlert {
                rule_id: "rule-1".into(),
                title: "站起来".into(),
                message: "喝水走动".into(),
                triggered_at: "2026-07-11T10:00:00.000Z".into(),
            });
        let handle = test_handle(runtime);

        let first = handle.take_snapshot().expect("首次快照应成功");
        let second = handle.take_snapshot().expect("第二次快照应成功");

        assert_eq!(first.foreground_alerts.len(), 1);
        assert_eq!(second.foreground_alerts.len(), 0);
    }

    #[test]
    fn invalid_rule_json_does_not_replace_current_runtime() {
        let handle = test_handle(runtime_with(interval_rule("2026-07-11T10:01:00Z")));

        assert!(handle.sync_rules_json(2, "{bad").is_err());
        assert_eq!(handle.take_snapshot().unwrap().version, 1);
    }

    #[test]
    fn replace_and_clear_commands_mutate_only_intended_runtime_fields() {
        let mut runtime = runtime_with(interval_rule("2026-07-11T10:01:00Z"));
        runtime.runtime_error = Some("denied".into());
        runtime.notifications_sent_delta = 2;
        let mut replacement = interval_rule("2026-07-11T11:01:00Z");
        replacement.title = "新标题".into();
        let (replace_tx, replace_rx) = std::sync::mpsc::sync_channel(1);

        process_command(
            &mut runtime,
            SchedulerCommand::Replace {
                version: 2,
                rules: vec![replacement],
                acknowledged: replace_tx,
            },
        );

        assert_eq!(replace_rx.recv().unwrap(), Ok(()));
        assert_eq!(runtime.version, 2);
        assert_eq!(runtime.rules[0].title, "新标题");
        assert_eq!(runtime.notifications_sent_delta, 2);
        assert_eq!(runtime.runtime_error.as_deref(), Some("denied"));

        let (clear_tx, clear_rx) = std::sync::mpsc::sync_channel(1);
        process_command(
            &mut runtime,
            SchedulerCommand::ClearError {
                acknowledged: clear_tx,
            },
        );

        assert_eq!(clear_rx.recv().unwrap(), Ok(()));
        assert_eq!(runtime.runtime_error, None);
        assert_eq!(runtime.version, 2);
    }

    #[test]
    fn replaced_past_due_rules_move_forward_without_notification_diagnostics() {
        let rules = normalize_replaced_rules(
            vec![interval_rule("2026-07-11T09:59:30Z")],
            parse("2026-07-11T10:00:00Z"),
        );

        assert_eq!(rules[0].last_triggered_at, None);
        assert_eq!(
            rules[0].next_trigger_at.as_deref(),
            Some("2026-07-11T10:01:00.000Z")
        );
        assert_eq!(rules[0].updated_at.as_str(), "2026-07-11T10:00:00.000Z");
    }
}
