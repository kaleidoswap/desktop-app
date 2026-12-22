#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::collections::HashMap;
use std::sync::{Arc, Mutex, RwLock};
use tauri::{AppHandle, Emitter, Listener, Manager, State, Window};

mod crypto;
mod db;
mod dca;
mod docker_node;
mod mainnet_passkey;
mod mainnet_wallet;
mod maker;
mod mind;
mod mind_hardware;
mod mind_runtime;
mod node_backend;
mod nwc;
mod p2p;
mod p2p_docker;
mod p2p_media;
mod p2p_networks;
mod rgb_node;
mod secret_store;
mod tray;

use dca::{DcaOrderInfo, DcaScheduler};
use docker_node::{DockerEnvironment, DockerNodeManager, DockerSpawnConfig};
use mind::MindProcess;
use nwc::NwcManager;
use p2p::{P2pProcess, P2pStartRequest, P2pStatus};
use rgb_node::{NodeProcess, NodeState};

#[derive(Default)]
pub(crate) struct CurrentAccount(pub(crate) RwLock<Option<db::Account>>);

// ── KaleidoMind sidecar commands ─────────────────────────────────────────
// Thin pipe to apps/provider. The frontend builds protocol.ts Command objects
// and sends them via `mind_send`; sidecar events arrive on the `mind-event`
// Tauri event (see mind.rs).

#[tauri::command]
fn mind_start(app: AppHandle, mind: State<Arc<MindProcess>>) -> Result<(), String> {
    mind.ensure_started(&app)
}

#[tauri::command]
fn mind_send(
    app: AppHandle,
    mind: State<Arc<MindProcess>>,
    payload: serde_json::Value,
) -> Result<(), String> {
    mind.send(&app, &payload)
}

// ── P2P market sidecar commands ──────────────────────────────────────────
// The `p2pd` trading daemon: start it for the current network, read its state, stop it.
// Its UI is served by the daemon itself on a local port (see p2p.rs).

#[tauri::command]
async fn p2p_start(
    app: AppHandle,
    p2p: State<'_, Arc<P2pProcess>>,
    config: P2pStartRequest,
) -> Result<P2pStatus, String> {
    let base = p2p_base(&app)?;
    let custom = p2p_networks::stored_relays(&base, &config.network_key);
    let listing = p2p_networks::listing_json(&config.network_key);
    let mut config = p2p_networks::resolve(config, custom)?;
    // the app's listing goes to the daemon as a file, rewritten at each start
    if let Some(json) = listing {
        std::fs::create_dir_all(&base).map_err(|e| format!("{}: {e}", base.display()))?;
        let path = base.join(format!("listed-{}.json", config.network));
        std::fs::write(&path, json).map_err(|e| format!("{}: {e}", path.display()))?;
        config.verified_assets_path = Some(path.to_string_lossy().into_owned());
    }
    let p2p = Arc::clone(&*p2p);
    tauri::async_runtime::spawn_blocking(move || p2p.ensure_started(&app, &config))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn p2p_networks() -> Vec<p2p_networks::NetworkInfo> {
    p2p_networks::list()
}

/// Beta builds default the first launch to Mutinynet. Stable builds keep mainnet.
#[tauri::command]
fn app_channel() -> &'static str {
    if cfg!(kaleidoswap_beta) {
        "beta"
    } else {
        "stable"
    }
}

/// The daemon's data directory, where the user's relay lists are kept too.
fn p2p_base(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    Ok(app
        .path()
        .app_data_dir()
        .map_err(|e| format!("no app data dir: {e}"))?
        .join("p2pd"))
}

/// Let the user pick an image for a new asset and copy it where the trading wallet's daemon reads
/// media from. The page never names a path: the dialog opens here.
#[tauri::command]
async fn p2p_pick_media(
    app: AppHandle,
    p2p: State<'_, Arc<p2p::P2pProcess>>,
    account: String,
) -> Result<Option<p2p_media::StagedMedia>, String> {
    use tauri_plugin_dialog::DialogExt;
    if account.is_empty()
        || !account
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_'))
    {
        return Err("the account name must be letters, digits, - or _".into());
    }
    let data_dir = p2p_base(&app)?.join(&account);
    // a daemon in Docker reads the same folder where it is mounted
    let in_docker = p2p.in_docker();
    tauri::async_runtime::spawn_blocking(move || {
        let picked = app
            .dialog()
            .file()
            .add_filter("Images", &["png", "jpg", "jpeg", "gif", "webp"])
            .blocking_pick_file();
        let Some(file) = picked else { return Ok(None) };
        let path = file.into_path().map_err(|e| e.to_string())?;
        let mut staged = p2p_media::stage(&path, &data_dir)?;
        if in_docker {
            staged.path = p2p_docker::media_path_in_container(&staged.path)
                .ok_or("the staged file has no name")?;
        }
        Ok(Some(staged))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn p2p_relays_get(
    app: AppHandle,
    network_key: String,
) -> Result<p2p_networks::RelaySettings, String> {
    p2p_networks::relay_settings(&p2p_base(&app)?, &network_key)
}

/// Save the user's relays for a network (`None` goes back to the app's defaults). They are checked
/// in `p2p_networks` and used from the daemon's next start.
#[tauri::command]
fn p2p_relays_set(
    app: AppHandle,
    network_key: String,
    relays: Option<Vec<String>>,
) -> Result<p2p_networks::RelaySettings, String> {
    p2p_networks::set_relays(&p2p_base(&app)?, &network_key, relays)
}

#[tauri::command]
async fn p2p_stop(p2p: State<'_, Arc<P2pProcess>>) -> Result<(), String> {
    let p2p = Arc::clone(&*p2p);
    tauri::async_runtime::spawn_blocking(move || p2p.stop())
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn p2p_request(
    p2p: State<'_, Arc<P2pProcess>>,
    method: String,
    path: String,
    body: Option<serde_json::Value>,
) -> Result<serde_json::Value, String> {
    let p2p = Arc::clone(&*p2p);
    tauri::async_runtime::spawn_blocking(move || p2p.request(&method, &path, body))
        .await
        .map_err(|e| e.to_string())?
}

/// A new recovery phrase for a trading wallet that does not exist yet.
#[tauri::command]
async fn p2p_generate_seed(app: AppHandle, network: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || p2p::generate_seed(&app, &network))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn p2p_profile_get(app: AppHandle, account: String) -> Result<Option<serde_json::Value>, String> {
    p2p::profile_get(&app, &account)
}

#[tauri::command]
fn p2p_profile_set(
    app: AppHandle,
    account: String,
    profile: serde_json::Value,
) -> Result<(), String> {
    p2p::profile_set(&app, &account, &profile)
}

/// Where the P2P daemon can run on this system: the bundled binary, Docker, or neither (and why).
#[tauri::command]
async fn p2p_available(app: AppHandle) -> Result<p2p_docker::Availability, String> {
    // asking Docker can take a moment, so not on the main thread
    tauri::async_runtime::spawn_blocking(move || p2p::availability(&app))
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn p2p_status(p2p: State<Arc<P2pProcess>>) -> P2pStatus {
    p2p.status()
}

#[tauri::command]
fn mind_stop(mind: State<Arc<MindProcess>>) -> Result<(), String> {
    mind.stop();
    Ok(())
}

/// Whether KaleidoMind can run without a download — a runtime has been
/// installed, or (in dev) the sibling repos are present. When false, the UI
/// prompts the on-demand download.
#[tauri::command]
fn mind_runtime_installed(app: AppHandle) -> bool {
    mind_runtime::is_installed(&app) || mind::provider_available(&app)
}

/// An older runtime version is installed — the UI labels the download as an update.
#[tauri::command]
fn mind_runtime_stale(app: AppHandle) -> bool {
    mind_runtime::is_stale(&app)
}

/// Download + install the agent runtime (provider/mcp/node) into app data.
/// Returns immediately; progress streams on the `mind-runtime` event.
#[tauri::command]
fn mind_runtime_install(app: AppHandle) -> Result<(), String> {
    mind_runtime::install(app)
}

#[tauri::command]
fn mind_is_running(mind: State<Arc<MindProcess>>) -> bool {
    mind.is_running()
}

#[derive(serde::Serialize)]
pub struct NodeLogsResponse {
    pub logs: Vec<String>,
    pub total: u32,
}

fn main() {
    dotenvy::dotenv().ok();
    // ring is the only provider built in (rustls with just its `ring` feature); rustls 0.23.48
    // deprecated it for lacking post-quantum key exchange
    #[allow(deprecated)]
    let _ = rustls::crypto::ring::default_provider().install_default();

    let node_process = Arc::new(Mutex::new(NodeProcess::new()));
    let docker_manager = Arc::new(Mutex::new(DockerNodeManager::new()));
    let dca_scheduler = Arc::new(DcaScheduler::new());
    let nwc_manager = Arc::new(NwcManager::new());
    let mind_process = Arc::new(MindProcess::new());
    let p2p_process = Arc::new(P2pProcess::new());
    let p2p_for_exit = Arc::clone(&p2p_process);

    tauri::Builder::default()
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_log::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .manage(Arc::clone(&node_process))
        .manage(Arc::clone(&docker_manager))
        .manage(Arc::clone(&dca_scheduler))
        .manage(Arc::clone(&nwc_manager))
        .manage(Arc::clone(&mind_process))
        .manage(Arc::clone(&p2p_process))
        .manage(Arc::new(maker::MakerSigner::default()))
        .manage(CurrentAccount::default())
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.emit("confirm-app-close", ());
                }
            }
        })
        .setup({
            let node_process = Arc::clone(&node_process);
            let docker_manager = Arc::clone(&docker_manager);
            let dca_scheduler = Arc::clone(&dca_scheduler);
            let nwc_manager = Arc::clone(&nwc_manager);
            move |app| {
                if let Some(main_window) = app.get_webview_window("main") {
                    node_process
                        .lock()
                        .unwrap_or_else(std::sync::PoisonError::into_inner)
                        .set_window(main_window.clone());
                    docker_manager
                        .lock()
                        .unwrap_or_else(std::sync::PoisonError::into_inner)
                        .set_window(main_window);
                }
                dca_scheduler.set_app_handle(app.handle().clone());
                nwc_manager.set_app_handle(app.handle().clone());
                // The NWC service and DCA scheduler both start lazily, once the
                // frontend detects the node is unlocked.
                db::init()?;

                // The agent runtime is downloaded on demand (mind_runtime) and
                // resolved at sidecar-start time, so nothing to wire up here.

                // Set up system tray
                tray::setup_tray(app.handle(), Arc::clone(&node_process))?;

                // Listen for node state changes to update tray menu
                let app_handle = app.handle().clone();
                app.listen("node-started", move |_| {
                    tray::update_tray_menu(&app_handle, NodeState::Running);
                });

                let app_handle = app.handle().clone();
                app.listen("node-stopped", move |_| {
                    tray::update_tray_menu(&app_handle, NodeState::Stopped);
                });

                let app_handle = app.handle().clone();
                app.listen("node-crashed", move |_| {
                    tray::update_tray_menu(
                        &app_handle,
                        NodeState::Failed("Node crashed".to_string()),
                    );
                });

                Ok(())
            }
        })
        .invoke_handler(tauri::generate_handler![
            close_splashscreen,
            // DB commands
            get_accounts,
            insert_account,
            update_account,
            delete_account,
            check_account_exists,
            set_current_account,
            get_current_account,
            get_account_by_name,
            // Node commands
            start_node,
            stop_node,
            get_node_logs,
            get_remote_node_logs,
            save_remote_logs_to_file,
            save_logs_to_file,
            is_node_running,
            get_running_node_account,
            get_node_state,
            probe_node_http,
            hide_main_window,
            quit_app,
            shutdown_node_and_quit,
            // Port management commands
            check_ports_available,
            get_running_node_ports,
            find_available_ports,
            stop_node_by_account,
            kill_processes_on_ports,
            // ChannelOrders commands
            insert_channel_order,
            get_channel_orders,
            delete_channel_order,
            // Mnemonic encryption commands
            store_encrypted_mnemonic,
            get_decrypted_mnemonic,
            // New command
            is_local_node_supported,
            get_local_node_capabilities,
            get_markdown_content,
            // DCA commands
            dca_start_scheduler,
            dca_stop_scheduler,
            dca_set_orders,
            dca_order_executed,
            dca_get_orders,
            dca_upsert_order,
            dca_delete_order,
            // NWC commands
            nwc_get_status,
            nwc_service_npub,
            nwc_start_service,
            nwc_stop_service,
            nwc_create_connection,
            nwc_list_connections,
            nwc_set_connection_enabled,
            nwc_revoke_connection,
            // LimitOrder commands
            limit_get_orders,
            limit_upsert_order,
            limit_delete_order,
            // Docker node commands
            check_docker_environment,
            is_docker_available,
            list_docker_environments,
            create_docker_environment,
            start_docker_node,
            stop_docker_node,
            // KaleidoMind sidecar commands
            mind_hardware::mind_hardware,
            mind_start,
            mind_send,
            mind_stop,
            mind_is_running,
            mind_runtime_installed,
            mind_runtime_stale,
            mind_runtime_install,
            // P2P market sidecar commands
            p2p_start,
            p2p_stop,
            p2p_status,
            p2p_request,
            p2p_generate_seed,
            p2p_profile_get,
            p2p_profile_set,
            p2p_available,
            p2p_networks,
            app_channel,
            mainnet_wallet::mainnet_wallet_status,
            mainnet_wallet::mainnet_wallet_generate,
            mainnet_wallet::mainnet_wallet_create,
            mainnet_passkey::mainnet_passkey_capability,
            mainnet_passkey::mainnet_passkey_register,
            mainnet_passkey::mainnet_passkey_derive,
            p2p_relays_get,
            p2p_pick_media,
            p2p_relays_set,
            maker::maker_view,
            maker::maker_set_mode,
            maker::maker_pair,
            maker::maker_pairing_request,
            maker::maker_api,
            maker::maker_sign_policy,
            maker::maker_signer_start,
            maker::maker_signer_stop,
            maker::maker_journal,
            maker::maker_btc_usd,
            maker::maker_wallet,
            maker::maker_wallet_address,
            maker::maker_wallet_create_coins,
            maker::maker_wallet_mint,
            maker::maker_send_state,
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application")
        .run(move |_app, event| {
            // leave the P2P daemon cleanly, so it takes its offers off the market and does not outlive the app
            if let tauri::RunEvent::Exit = event {
                p2p_for_exit.stop();
            }
        });
}

#[tauri::command]
fn close_splashscreen(window: Window) {
    // Resolve the Tauri command immediately so renderer reloads don't leave a stale callback.
    window.show().unwrap();

    tauri::async_runtime::spawn_blocking(move || {
        std::thread::sleep(std::time::Duration::from_millis(1000));
        if let Some(splashscreen) = window.get_webview_window("splashscreen") {
            let _ = splashscreen.close();
        }
    });
}

#[tauri::command]
fn hide_main_window(window: Window) -> Result<(), String> {
    window
        .hide()
        .map_err(|e| format!("Failed to hide main window: {}", e))?;

    #[cfg(target_os = "macos")]
    {
        let app = window.app_handle();
        let _ = app.set_activation_policy(tauri::ActivationPolicy::Accessory);
    }

    Ok(())
}

#[tauri::command]
fn quit_app(app: tauri::AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn shutdown_node_and_quit(
    app: tauri::AppHandle,
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
) {
    tray::shutdown_node_and_exit(app, Arc::clone(&*node_process));
}

#[tauri::command]
async fn start_node(
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
    network: String,
    datapath: Option<String>,
    daemon_listening_port: String,
    ldk_peer_listening_port: String,
    account_name: String,
) -> Result<(), String> {
    println!("Received start_node command for account: {}", account_name);
    println!("Parameters:");
    println!("  Network: {}", network);
    println!("  Datapath: {:?}", datapath);
    println!("  Daemon port: {}", daemon_listening_port);
    println!("  LDK peer port: {}", ldk_peer_listening_port);

    let node_process = Arc::clone(&*node_process);
    let account_name_for_spawn = account_name.clone();

    let spawn_result = tauri::async_runtime::spawn_blocking({
        let node_process = Arc::clone(&node_process);
        move || {
            let node_process = match node_process.lock() {
                Ok(process) => process,
                Err(e) => {
                    let err = format!("Failed to acquire lock on node process: {}", e);
                    println!("{}", err);
                    return Err(err);
                }
            };

            let state_arc = node_process.get_state_arc();
            let daemon_port = match node_process.start_spawn_only(
                network,
                datapath,
                daemon_listening_port,
                ldk_peer_listening_port,
                account_name_for_spawn,
            ) {
                Ok(port) => port,
                Err(e) => {
                    println!("Failed to start node: {}", e);
                    return Err(e);
                }
            };

            Ok::<_, String>((daemon_port, state_arc))
        }
    })
    .await
    .map_err(|e| format!("Failed to join node startup task: {}", e))?;

    let (daemon_port, state_arc) = spawn_result?;
    let node_process_for_readiness = Arc::clone(&node_process);
    let account_name_for_readiness = account_name.clone();

    tauri::async_runtime::spawn_blocking(move || {
        if let Err(readiness_error) =
            NodeProcess::wait_for_http_ready_static(daemon_port, state_arc)
        {
            let err = format!(
                "Node process started but never became ready: {}",
                readiness_error
            );

            if let Ok(node_process) = node_process_for_readiness.lock() {
                node_process.handle_http_wait_error(&readiness_error);
            }

            println!("Failed to start node: {}", err);
            return Err(err);
        }

        match node_process_for_readiness.lock() {
            Ok(node_process) => {
                node_process.finalize_running(&account_name_for_readiness);
                println!("Node started successfully");
                Ok(())
            }
            Err(e) => {
                let err = format!(
                    "Failed to acquire lock on node process after readiness: {}",
                    e
                );
                println!("{}", err);
                Err(err)
            }
        }
    })
    .await
    .map_err(|e| format!("Failed to join node readiness task: {}", e))??;

    println!("start_node command returning success");
    Ok(())
}

#[tauri::command]
fn stop_node(node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>) -> Result<(), String> {
    let node_process = node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if node_process.is_running() {
        node_process.stop();
        Ok(())
    } else {
        Err("RGB Lightning Node is not running.".to_string())
    }
}

#[tauri::command]
fn get_accounts() -> Result<Vec<db::Account>, String> {
    match db::get_accounts() {
        Ok(configs) => Ok(configs),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn insert_account(
    name: String,
    network: String,
    datapath: Option<String>,
    rpc_connection_url: String,
    node_url: String,
    indexer_url: String,
    proxy_endpoint: String,
    default_lsp_url: String,
    maker_urls: String,
    default_maker_url: String,
    daemon_listening_port: String,
    ldk_peer_listening_port: String,
    bearer_token: Option<String>,
    language: Option<String>,
) -> Result<usize, String> {
    match db::insert_account(
        name,
        network,
        datapath,
        rpc_connection_url,
        node_url,
        indexer_url,
        proxy_endpoint,
        default_lsp_url,
        maker_urls,
        default_maker_url,
        daemon_listening_port,
        ldk_peer_listening_port,
        bearer_token,
        language,
    ) {
        Ok(num_rows) => Ok(num_rows),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn update_account(
    state: tauri::State<CurrentAccount>,
    name: String,
    network: String,
    datapath: Option<String>,
    rpc_connection_url: String,
    node_url: String,
    indexer_url: String,
    proxy_endpoint: String,
    default_lsp_url: String,
    maker_urls: String,
    default_maker_url: String,
    daemon_listening_port: String,
    ldk_peer_listening_port: String,
    bearer_token: Option<String>,
    language: Option<String>,
) -> Result<usize, String> {
    let num_rows = db::update_account(
        name.clone(),
        network,
        datapath,
        rpc_connection_url,
        node_url,
        indexer_url,
        proxy_endpoint,
        default_lsp_url,
        maker_urls,
        default_maker_url,
        daemon_listening_port,
        ldk_peer_listening_port,
        bearer_token,
        language,
    )
    .map_err(|e| e.to_string())?;

    // Keep the in-memory account (read by the KaleidoMind sidecar) in sync.
    let mut current = state
        .0
        .write()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if current.as_ref().is_some_and(|a| a.name == name) {
        if let Ok(Some(account)) = db::get_account_by_name(&name) {
            *current = Some(account);
        }
    }
    Ok(num_rows)
}

#[tauri::command]
fn delete_account(
    node_process: tauri::State<Arc<Mutex<NodeProcess>>>,
    name: String,
) -> Result<usize, String> {
    println!("Attempting to delete account: {}", name);

    // Stop the node if it's running
    let node_process = node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if node_process.is_running() {
        println!("Stopping node for account: {}", name);
        node_process.stop();
    }

    match db::delete_account(name.clone()) {
        Ok(num_rows) => {
            println!("Successfully deleted account: {}", name);
            Ok(num_rows)
        }
        Err(e) => {
            println!("Failed to delete account {}: {}", name, e);
            Err(e.to_string())
        }
    }
}

#[tauri::command]
fn check_account_exists(name: String) -> Result<bool, String> {
    match db::check_account_exists(&name) {
        Ok(exists) => Ok(exists),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn set_current_account(
    app: AppHandle,
    state: tauri::State<CurrentAccount>,
    mind: State<Arc<MindProcess>>,
    account_name: Option<String>,
) -> Result<Option<db::Account>, String> {
    let account = if let Some(name) = account_name {
        Some(
            db::get_accounts()
                .map_err(|e| e.to_string())?
                .into_iter()
                .find(|a| a.name == name)
                .ok_or_else(|| "Account not found".to_string())?,
        )
    } else {
        None
    };
    mind.stop_with_update(|| {
        *state
            .0
            .write()
            .unwrap_or_else(std::sync::PoisonError::into_inner) = account.clone();
    });
    let _ = app.emit(
        mind::MIND_EVENT,
        serde_json::json!({
            "type": "status", "on": false, "activeModelId": null,
            "activeModelName": null, "tokensPerSecond": null, "startedAt": null
        }),
    );
    Ok(account)
}

#[tauri::command]
fn get_current_account(state: tauri::State<CurrentAccount>) -> Option<db::Account> {
    state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .clone()
}

#[tauri::command]
fn get_account_by_name(name: String) -> Result<Option<db::Account>, String> {
    match db::get_account_by_name(&name) {
        Ok(account) => Ok(account),
        Err(e) => Err(e.to_string()),
    }
}

/// Page 1 holds the newest `page_size` lines; each page is in chronological
/// order so it reads top to bottom like a terminal.
fn paginate_newest_first(all_logs: &[String], page: u32, page_size: u32) -> NodeLogsResponse {
    let total = all_logs.len();
    let page_size = page_size.max(1) as usize;
    let skip = (page.max(1) as usize - 1).saturating_mul(page_size);
    let end = total.saturating_sub(skip);
    let start = end.saturating_sub(page_size);
    NodeLogsResponse {
        logs: all_logs[start..end].to_vec(),
        total: total as u32,
    }
}

#[tauri::command]
fn get_node_logs(
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
    page: u32,
    page_size: u32,
) -> Result<NodeLogsResponse, String> {
    let node_process = node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let all_logs = node_process.get_logs();
    Ok(paginate_newest_first(&all_logs, page, page_size))
}

const MAX_CONTAINER_LOG_LINES: usize = 2000;

#[derive(serde::Serialize)]
struct RemoteNodeLogsResponse {
    available: bool,
    /// Docker container the logs come from, when found.
    container: Option<String>,
    /// Why logs are unavailable: "remote_host", "invalid_url", "no_container".
    reason: Option<String>,
    logs: Vec<String>,
    total: u32,
}

impl RemoteNodeLogsResponse {
    fn unavailable(reason: &str) -> Self {
        Self {
            available: false,
            container: None,
            reason: Some(reason.to_string()),
            logs: Vec::new(),
            total: 0,
        }
    }
}

/// All available logs (oldest first) of a node the app did not spawn
/// itself, plus the container they come from. Only possible when the node
/// runs on this machine: either the Docker node started by the app, or any
/// Docker container publishing the node URL's port on localhost. Blocking.
fn read_local_container_logs(
    docker_manager: &Arc<Mutex<DockerNodeManager>>,
    node_url: &str,
) -> Result<(Vec<String>, Option<String>), &'static str> {
    let url = reqwest::Url::parse(node_url).map_err(|_| "invalid_url")?;
    let is_local = matches!(
        url.host_str(),
        Some("localhost") | Some("127.0.0.1") | Some("[::1]") | Some("::1")
    );
    let port = url
        .port_or_known_default()
        .filter(|_| is_local)
        .ok_or("remote_host")?;
    {
        let dm = docker_manager
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        if dm.is_running() && dm.get_daemon_port() == Some(port) {
            let (logs, _) = dm.get_logs_paginated(1, u32::MAX);
            return Ok((logs, dm.get_current_environment()));
        }
    }
    let (id, name) = DockerNodeManager::find_container_for_port(port).ok_or("no_container")?;
    match DockerNodeManager::container_logs(&id, MAX_CONTAINER_LOG_LINES) {
        Ok(lines) => Ok((lines, Some(name))),
        Err(e) => {
            log::warn!("docker logs failed for {}: {}", name, e);
            Err("no_container")
        }
    }
}

#[tauri::command]
async fn get_remote_node_logs(
    docker_manager: tauri::State<'_, Arc<Mutex<DockerNodeManager>>>,
    node_url: String,
    page: u32,
    page_size: u32,
) -> Result<RemoteNodeLogsResponse, String> {
    let docker_manager = Arc::clone(&*docker_manager);
    tauri::async_runtime::spawn_blocking(move || {
        match read_local_container_logs(&docker_manager, &node_url) {
            Ok((lines, container)) => {
                let page_logs = paginate_newest_first(&lines, page, page_size);
                RemoteNodeLogsResponse {
                    available: true,
                    container,
                    reason: None,
                    logs: page_logs.logs,
                    total: page_logs.total,
                }
            }
            Err(reason) => RemoteNodeLogsResponse::unavailable(reason),
        }
    })
    .await
    .map_err(|e| format!("Failed to read container logs: {}", e))
}

#[tauri::command]
async fn save_remote_logs_to_file(
    docker_manager: tauri::State<'_, Arc<Mutex<DockerNodeManager>>>,
    node_url: String,
    file_path: String,
) -> Result<(), String> {
    let docker_manager = Arc::clone(&*docker_manager);
    tauri::async_runtime::spawn_blocking(move || {
        let (lines, _) = read_local_container_logs(&docker_manager, &node_url)
            .map_err(|reason| format!("Node logs are not available ({})", reason))?;
        std::fs::write(&file_path, lines.join("\n"))
            .map_err(|e| format!("Failed to write logs to file: {}", e))
    })
    .await
    .map_err(|e| format!("Failed to export container logs: {}", e))?
}

#[tauri::command]
async fn save_logs_to_file(
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
    file_path: String,
) -> Result<(), String> {
    node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .save_logs_to_file(&file_path)
}

#[tauri::command]
fn is_node_running(
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
    account_name: Option<String>,
) -> bool {
    let node_process = node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    if let Some(account_name) = account_name {
        node_process.is_running_for_account(&account_name)
    } else {
        node_process.is_running()
    }
}

#[tauri::command]
fn get_running_node_account(
    node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>,
) -> Option<String> {
    node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .get_current_account()
}

#[tauri::command]
fn get_node_state(node_process: tauri::State<'_, Arc<Mutex<NodeProcess>>>) -> rgb_node::NodeState {
    node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .get_state()
}

#[tauri::command]
async fn probe_node_http(daemon_port: u16) -> Result<u16, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(2))
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {}", e))?;

    let response = client
        .get(format!("http://127.0.0.1:{}/nodeinfo", daemon_port))
        .send()
        .await
        .map_err(|e| format!("Failed to reach node on port {}: {}", daemon_port, e))?;

    Ok(response.status().as_u16())
}

#[tauri::command]
fn check_ports_available(ports: Vec<String>) -> Result<HashMap<String, bool>, String> {
    let mut result = HashMap::new();
    for port in ports {
        match port.parse::<u16>() {
            Ok(port_num) => {
                result.insert(
                    port.clone(),
                    rgb_node::NodeProcess::is_port_available(port_num),
                );
            }
            Err(e) => {
                return Err(format!("Invalid port number {}: {}", port, e));
            }
        }
    }
    Ok(result)
}

#[tauri::command]
fn get_running_node_ports(
    node_process: tauri::State<Arc<Mutex<rgb_node::NodeProcess>>>,
) -> HashMap<String, String> {
    node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .get_running_node_ports()
}

#[tauri::command]
fn find_available_ports(
    base_daemon_port: Option<u16>,
    base_ldk_port: Option<u16>,
) -> Result<HashMap<String, u16>, String> {
    let (daemon_port, ldk_port) = rgb_node::NodeProcess::find_available_ports(
        base_daemon_port.unwrap_or(3001),
        base_ldk_port.unwrap_or(9735),
    );

    let mut result = HashMap::new();
    result.insert("daemon".to_string(), daemon_port);
    result.insert("ldk".to_string(), ldk_port);
    Ok(result)
}

#[tauri::command]
fn stop_node_by_account(
    node_process: tauri::State<Arc<Mutex<rgb_node::NodeProcess>>>,
    account_name: String,
) -> Result<(), String> {
    let node_process = node_process
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    node_process.stop_by_account(&account_name)
}

#[tauri::command]
fn kill_processes_on_ports(ports: Vec<u16>) -> Result<HashMap<u16, bool>, String> {
    let mut results = HashMap::new();
    for port in ports {
        let killed = kill_process_on_port(port);
        results.insert(port, killed);
    }
    // Give OS time to release the ports
    std::thread::sleep(std::time::Duration::from_millis(1500));
    Ok(results)
}

#[cfg(unix)]
fn kill_process_on_port(port: u16) -> bool {
    use std::process::Command;

    // Use lsof to find the PID listening on the port
    let output = Command::new("lsof")
        .args(["-ti", &format!(":{}", port)])
        .output();

    match output {
        Ok(out) => {
            let pids_str = String::from_utf8_lossy(&out.stdout);
            let pids: Vec<&str> = pids_str.trim().lines().collect();
            if pids.is_empty() || pids[0].is_empty() {
                return false;
            }
            let mut any_killed = false;
            for pid_str in pids {
                if let Ok(pid) = pid_str.trim().parse::<i32>() {
                    println!("Killing process {} on port {}", pid, port);
                    unsafe {
                        libc::kill(pid, libc::SIGTERM);
                    }
                    any_killed = true;
                }
            }
            // If SIGTERM didn't work, try SIGKILL after a short wait
            if any_killed {
                std::thread::sleep(std::time::Duration::from_millis(500));
                let recheck = Command::new("lsof")
                    .args(["-ti", &format!(":{}", port)])
                    .output();
                if let Ok(out) = recheck {
                    let remaining = String::from_utf8_lossy(&out.stdout);
                    for pid_str in remaining.trim().lines() {
                        if let Ok(pid) = pid_str.trim().parse::<i32>() {
                            println!("Force killing process {} on port {}", pid, port);
                            unsafe {
                                libc::kill(pid, libc::SIGKILL);
                            }
                        }
                    }
                }
            }
            any_killed
        }
        Err(e) => {
            eprintln!("Failed to run lsof for port {}: {}", port, e);
            false
        }
    }
}

#[cfg(windows)]
fn kill_process_on_port(port: u16) -> bool {
    use std::os::windows::process::CommandExt;
    use std::process::Command;
    const CREATE_NO_WINDOW: u32 = 0x08000000;

    // Use netstat to find the PID listening on the port
    let output = Command::new("netstat")
        .args(["-ano", "-p", "TCP"])
        .creation_flags(CREATE_NO_WINDOW)
        .output();

    match output {
        Ok(out) => {
            let output_str = String::from_utf8_lossy(&out.stdout);
            let mut any_killed = false;

            for line in output_str.lines() {
                // Match lines like "  TCP    0.0.0.0:3001    0.0.0.0:0    LISTENING    12345"
                let parts: Vec<&str> = line.split_whitespace().collect();
                if parts.len() >= 5 && parts[3] == "LISTENING" {
                    if let Some(addr) = parts[1].rsplit(':').next() {
                        if addr == port.to_string() {
                            if let Ok(pid) = parts[4].parse::<u32>() {
                                println!("Killing process {} on port {}", pid, port);
                                let kill_result = Command::new("taskkill")
                                    .args(["/PID", &pid.to_string(), "/F"])
                                    .creation_flags(CREATE_NO_WINDOW)
                                    .output();
                                if let Ok(kill_out) = kill_result {
                                    if kill_out.status.success() {
                                        any_killed = true;
                                    }
                                }
                            }
                        }
                    }
                }
            }
            any_killed
        }
        Err(e) => {
            eprintln!("Failed to run netstat for port {}: {}", port, e);
            false
        }
    }
}

#[cfg(not(any(unix, windows)))]
fn kill_process_on_port(_port: u16) -> bool {
    false
}

#[tauri::command]
fn insert_channel_order(
    state: tauri::State<CurrentAccount>,
    #[allow(non_snake_case)] orderId: String,
    status: String,
    payload: String,
    #[allow(non_snake_case)] createdAt: String,
) -> Result<usize, String> {
    // Get current account
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account.as_ref().ok_or_else(|| {
        "No account is currently selected. Please select an account first.".to_string()
    })?;

    db::insert_channel_order(account.id, orderId, status, payload, createdAt)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn get_channel_orders(
    state: tauri::State<CurrentAccount>,
) -> Result<Vec<db::ChannelOrder>, String> {
    // Get current account
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account_id = current_account.as_ref().map(|account| account.id);

    db::get_channel_orders(account_id).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_channel_order(
    state: tauri::State<CurrentAccount>,
    #[allow(non_snake_case)] orderId: String,
) -> Result<usize, String> {
    // Get current account
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account.as_ref().ok_or_else(|| {
        "No account is currently selected. Please select an account first.".to_string()
    })?;

    db::delete_channel_order(account.id, orderId).map_err(|e| e.to_string())
}

// These ask Docker, which can take seconds or hang: off the main thread, or the whole app waits.
#[tauri::command]
async fn is_local_node_supported() -> bool {
    // Local node is supported if native binary OR Docker is available
    tauri::async_runtime::spawn_blocking(|| {
        rgb_node::NodeProcess::is_local_node_supported() || DockerNodeManager::is_docker_available()
    })
    .await
    .unwrap_or(false)
}

#[tauri::command]
async fn get_local_node_capabilities() -> Result<HashMap<String, bool>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let mut caps = HashMap::new();
        caps.insert(
            "native".to_string(),
            rgb_node::NodeProcess::is_local_node_supported(),
        );
        caps.insert(
            "docker".to_string(),
            DockerNodeManager::is_docker_available(),
        );
        caps
    })
    .await
    .map_err(|error| error.to_string())
}

#[tauri::command]
async fn get_markdown_content(app: tauri::AppHandle, file_path: String) -> Result<String, String> {
    use std::path::PathBuf;

    // A "../docs/" relative path resolves against the resource dir (bundled)
    // or the Cargo manifest dir (dev).
    let resolved_path = if file_path.starts_with("../docs/") {
        let filename = file_path.strip_prefix("../docs/").unwrap_or(&file_path);

        if cfg!(debug_assertions) {
            // Dev mode: resolve relative to the Cargo manifest dir
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("..")
                .join("docs")
                .join(filename)
        } else {
            // Production: resolve from the bundled resource directory
            let resource_dir = app
                .path()
                .resource_dir()
                .map_err(|e| format!("Failed to get resource directory: {}", e))?;

            // Tauri bundles "../docs" as "_up_/docs" on macOS/Linux
            let candidate = resource_dir.join("_up_").join("docs").join(filename);
            if candidate.exists() {
                candidate
            } else {
                // Fallback: try "docs" directly (Windows layout)
                resource_dir.join("docs").join(filename)
            }
        }
    } else {
        PathBuf::from(&file_path)
    };

    let content = tokio::fs::read_to_string(&resolved_path)
        .await
        .map_err(|e| format!("Failed to read {}: {}", resolved_path.display(), e))?;
    Ok(content)
}

/// Encrypt a mnemonic with the user's password and store it for the account.
#[tauri::command]
fn store_encrypted_mnemonic(
    account_name: String,
    mnemonic: String,
    password: String,
) -> Result<(), String> {
    // Encrypt the mnemonic
    let (encrypted, salt, nonce) = crypto::encrypt_mnemonic(&mnemonic, &password)
        .map_err(|e| format!("Failed to encrypt mnemonic: {}", e))?;

    // Store in database
    db::store_encrypted_mnemonic(&account_name, &encrypted, &salt, &nonce)
        .map_err(|e| format!("Failed to store encrypted mnemonic: {}", e))?;

    Ok(())
}

#[tauri::command]
fn dca_get_orders(state: tauri::State<CurrentAccount>) -> Result<Vec<String>, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::get_dca_orders(account.id).map_err(|e| e.to_string())
}

#[tauri::command]
fn dca_upsert_order(
    state: tauri::State<CurrentAccount>,
    order_id: String,
    payload: String,
) -> Result<usize, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::upsert_dca_order(account.id, order_id, payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn dca_delete_order(
    state: tauri::State<CurrentAccount>,
    order_id: String,
) -> Result<usize, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::delete_dca_order(account.id, order_id).map_err(|e| e.to_string())
}

// NWC (Nostr Wallet Connect) commands

/// Report whether the NWC service is currently running.
#[tauri::command]
fn nwc_get_status(nwc: tauri::State<'_, Arc<NwcManager>>) -> bool {
    nwc.is_running()
}

/// The bech32 npub of the running NWC service (None if not running).
#[tauri::command]
fn nwc_service_npub(nwc: tauri::State<'_, Arc<NwcManager>>) -> Option<String> {
    nwc.service_npub()
}

/// Start the NWC service for the current account. The service identity is a
/// random Nostr key generated + persisted per account (independent of the
/// wallet seed), so no password is required and it works for every account
/// type. Points the RLN bridge at the account's node URL.
#[tauri::command]
async fn nwc_start_service(
    nwc: tauri::State<'_, Arc<NwcManager>>,
    state: tauri::State<'_, CurrentAccount>,
) -> Result<(), String> {
    let (account_id, network, node_url, proxy_endpoint) = {
        let current = state
            .0
            .read()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        let account = current
            .as_ref()
            .ok_or_else(|| "No account is currently selected.".to_string())?;
        (
            account.id,
            account.network.clone(),
            account.node_url.clone(),
            account.proxy_endpoint.clone(),
        )
    };

    nwc.start(nwc::StartConfig {
        account_id,
        network,
        node_url,
        proxy_endpoint,
        relays: Vec::new(),
    })
    .await
}

/// Stop the NWC service (called on lock / quit).
#[tauri::command]
async fn nwc_stop_service(nwc: tauri::State<'_, Arc<NwcManager>>) -> Result<(), String> {
    nwc.stop().await;
    Ok(())
}

/// Create a new app connection and return its `nostr+walletconnect://` URI.
#[tauri::command]
fn nwc_create_connection(
    nwc: tauri::State<'_, Arc<NwcManager>>,
    state: tauri::State<'_, CurrentAccount>,
    name: String,
    methods: Vec<String>,
    budget_msat: Option<i64>,
) -> Result<String, String> {
    let account_id = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .as_ref()
        .map(|a| a.id)
        .ok_or_else(|| "No account is currently selected.".to_string())?;
    nwc.create_connection(account_id, &name, &methods, budget_msat)
}

/// List the current account's NWC connections.
#[tauri::command]
fn nwc_list_connections(
    state: tauri::State<CurrentAccount>,
) -> Result<Vec<db::NwcConnection>, String> {
    let account_id = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .as_ref()
        .map(|a| a.id)
        .ok_or_else(|| "No account is currently selected.".to_string())?;
    db::get_nwc_connections(account_id).map_err(|e| e.to_string())
}

/// Enable or disable a connection without deleting it.
#[tauri::command]
fn nwc_set_connection_enabled(id: i32, enabled: bool) -> Result<usize, String> {
    db::set_nwc_connection_enabled(id, enabled).map_err(|e| e.to_string())
}

/// Revoke (delete) a connection.
#[tauri::command]
fn nwc_revoke_connection(state: tauri::State<CurrentAccount>, id: i32) -> Result<usize, String> {
    let account_id = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
        .as_ref()
        .map(|a| a.id)
        .ok_or_else(|| "No account is currently selected.".to_string())?;
    db::delete_nwc_connection(account_id, id).map_err(|e| e.to_string())
}

/// Start the DCA scheduler (called when node becomes unlocked).
#[tauri::command]
fn dca_start_scheduler(scheduler: tauri::State<'_, Arc<DcaScheduler>>) {
    scheduler.start();
}

/// Stop the DCA scheduler (called when node is locked/stopped).
#[tauri::command]
fn dca_stop_scheduler(scheduler: tauri::State<'_, Arc<DcaScheduler>>) {
    scheduler.stop();
}

/// Update the DCA scheduler with the current list of active orders from the frontend.
#[tauri::command]
fn dca_set_orders(scheduler: tauri::State<'_, Arc<DcaScheduler>>, orders: Vec<DcaOrderInfo>) {
    scheduler.set_orders(orders);
}

/// Called by the frontend after a DCA execution to update last_executed_at timestamp.
#[tauri::command]
fn dca_order_executed(
    scheduler: tauri::State<'_, Arc<DcaScheduler>>,
    order_id: String,
    timestamp: u64,
) {
    scheduler.update_last_executed(&order_id, timestamp);
}

#[tauri::command]
fn limit_get_orders(state: tauri::State<CurrentAccount>) -> Result<Vec<String>, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::get_limit_orders(account.id).map_err(|e| e.to_string())
}

#[tauri::command]
fn limit_upsert_order(
    state: tauri::State<CurrentAccount>,
    order_id: String,
    payload: String,
) -> Result<usize, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::upsert_limit_order(account.id, order_id, payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn limit_delete_order(
    state: tauri::State<CurrentAccount>,
    order_id: String,
) -> Result<usize, String> {
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account selected".to_string())?;
    db::delete_limit_order(account.id, order_id).map_err(|e| e.to_string())
}

/// Retrieve and decrypt an account's mnemonic; errors if the password is wrong.
#[tauri::command]
fn get_decrypted_mnemonic(
    state: tauri::State<CurrentAccount>,
    password: String,
) -> Result<String, String> {
    // Get current account
    let current_account = state
        .0
        .read()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    let account = current_account
        .as_ref()
        .ok_or_else(|| "No account is currently selected.".to_string())?;

    // Retrieve encrypted mnemonic from database
    let (encrypted, salt, nonce) = db::get_encrypted_mnemonic(&account.name)
        .map_err(|e| format!("Failed to retrieve encrypted mnemonic: {}", e))?
        .ok_or_else(|| "No mnemonic stored for this account.".to_string())?;

    // Decrypt the mnemonic
    let mnemonic = crypto::decrypt_mnemonic(&encrypted, &password, &salt, &nonce).map_err(|e| {
        format!(
            "Failed to decrypt mnemonic: {}. This usually means the password is incorrect.",
            e
        )
    })?;

    Ok(mnemonic)
}

// Docker node management commands

#[tauri::command]
fn check_docker_environment(account_name: String) -> Option<DockerEnvironment> {
    DockerNodeManager::check_environment_exists(&account_name)
}

#[tauri::command]
async fn is_docker_available() -> bool {
    tauri::async_runtime::spawn_blocking(DockerNodeManager::is_docker_available)
        .await
        .unwrap_or(false)
}

#[tauri::command]
fn list_docker_environments() -> Vec<DockerEnvironment> {
    DockerNodeManager::list_environments(None)
}

#[tauri::command]
fn create_docker_environment(config: DockerSpawnConfig) -> Result<DockerEnvironment, String> {
    DockerNodeManager::create_environment(&config, None)
}

#[tauri::command]
async fn start_docker_node(
    docker_manager: tauri::State<'_, Arc<Mutex<DockerNodeManager>>>,
    env_name: String,
    node_index: Option<u16>,
) -> Result<u16, String> {
    println!("Starting Docker node for environment: {}", env_name);
    let docker_manager = Arc::clone(&*docker_manager);
    let idx = node_index.unwrap_or(0);

    tauri::async_runtime::spawn_blocking(move || {
        let dm = docker_manager
            .lock()
            .map_err(|e| format!("Lock error: {}", e))?;
        dm.start(&env_name, idx, None)
    })
    .await
    .map_err(|e| format!("Failed to join Docker startup task: {}", e))?
}

#[tauri::command]
fn stop_docker_node(
    docker_manager: tauri::State<'_, Arc<Mutex<DockerNodeManager>>>,
) -> Result<(), String> {
    let dm = docker_manager
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner);
    dm.stop()
}

#[cfg(test)]
mod node_logs_tests {
    use super::paginate_newest_first;

    fn lines(n: usize) -> Vec<String> {
        (0..n).map(|i| i.to_string()).collect()
    }

    #[test]
    fn first_page_is_the_newest_lines_in_order() {
        let r = paginate_newest_first(&lines(10), 1, 3);
        assert_eq!(r.logs, vec!["7", "8", "9"]);
        assert_eq!(r.total, 10);
    }

    #[test]
    fn last_page_is_partial_and_past_the_end_is_empty() {
        assert_eq!(paginate_newest_first(&lines(10), 4, 3).logs, vec!["0"]);
        assert!(paginate_newest_first(&lines(10), 5, 3).logs.is_empty());
        assert!(paginate_newest_first(&[], 1, 3).logs.is_empty());
    }

    #[test]
    fn zero_page_or_size_does_not_panic() {
        assert_eq!(paginate_newest_first(&lines(3), 0, 0).logs, vec!["2"]);
    }
}
