//! Meatro Flow R: app desktop bằng Rust, giao diện gpui-kit. Một app quản lý mọi project trên máy;
//! dữ liệu nằm ở `~/.meatro-flow/projects/`, agent nối vào qua MCP do app mở sẵn.
#![cfg_attr(all(windows, not(debug_assertions)), windows_subsystem = "windows")]
#[macro_use(tr, trf)]
extern crate mflow_core;
mod agent;
mod app;
mod data;
mod env;
mod flow;
mod frame;
mod help;
mod modal;
mod panel;
mod qc;
mod runs;
mod screens;
mod share;
mod store;
mod tasks;
mod ui;

use app::{AppView, Ev};
use gpui_kit::component::TitleBar;
use gpui_kit::*;
use mflow_core::http::Server;
use mflow_core::registry::config_dir;
use mflow_core::service::{Options, Service};
use mflow_core::share::Share;
use std::sync::Arc;

pub const NAME: &str = "Meatro Flow R";
/// Cổng quen của app: agent lưu địa chỉ MCP này.
pub const PORT: u16 = 4610;

/// Mỗi máy chỉ chạy một bản. Bản mở sau nhờ bản đang chạy hiện cửa sổ rồi thoát.
fn only_one() -> Option<std::fs::File> {
    let _ = std::fs::create_dir_all(config_dir());
    let f = std::fs::File::create(config_dir().join("app-r.lock")).ok()?;
    if f.try_lock().is_ok() { return Some(f); }
    let _ = std::fs::write(config_dir().join("app-r.show"), "");
    println!("{}", trf!("{NAME} is already running, brought its window to the front.", "{NAME} đang chạy, đã gọi cửa sổ ra."));
    std::process::exit(0)
}

fn main() {
    env::setup();
    let lock = only_one();
    let base = std::env::var("MFLOW_APP_PORT").ok().and_then(|p| p.parse().ok()).unwrap_or(PORT);
    let free = std::net::TcpListener::bind(("127.0.0.1", base)).is_ok();
    let (tx, rx) = futures_channel::mpsc::unbounded::<Ev>();
    let (tx2, tx3) = (tx.clone(), tx.clone());
    let svc = Service::new(Options {
        jobs: true,
        // Bản Electron đang chạy thì nó giữ tin nhắn trong bộ nhớ: dùng chung file sẽ ghi đè lên nhau.
        agent_dir: (!free).then(|| config_dir().join("agent-r")),
        on_message: Some(Arc::new(move |p, m| { let _ = tx.unbounded_send(Ev::Message(p.into(), m.clone())); })),
        on_jobs: Some(Arc::new(move || { let _ = tx2.unbounded_send(Ev::Jobs); })),
        ..Default::default()
    });
    let server = (base..base + 10).find_map(|p| Server::start(svc.clone(), "127.0.0.1", p).ok());
    let port = server.as_ref().map(|s| s.port);

    // Cho máy khác nối vào (chế độ host), cổng riêng.
    let share = Share::open(svc.clone(), Arc::new(move |m| { let _ = tx3.unbounded_send(Ev::Share(m)); }));
    let core = svc.clone();
    gpui_kit::application().with_assets(gpui_kit::assets::AllAssets).run(move |cx| {
        gpui_kit::init(cx);
        frame::bind_keys(cx);
        ui::apply_theme(store::Store::open().str("theme") == Some("light"), cx);
        // macOS thoát thẳng trong `quit`, không quay lại `main`: dọn ở đây cho mọi hệ điều hành.
        let end = (core.clone(), share.clone());
        cx.on_app_quit(move |_| { end.1.close(); end.0.close(); async {} }).detach();
        cx.on_window_closed(|cx, _| if cx.windows().is_empty() { cx.quit(); }).detach();
        let options = WindowOptions {
            app_id: Some("meatro-flow-r".into()),
            titlebar: Some(TitlebarOptions { title: Some(NAME.into()), ..TitleBar::title_bar_options() }),
            window_bounds: Some(WindowBounds::centered(None, size(px(1400.), px(880.)), cx)),
            window_decorations: Some(WindowDecorations::Client),
            window_min_size: Some(size(px(860.), px(540.))),
            ..TitleBar::window_options()
        };
        gpui_kit::open_window(options, cx, move |window, cx| {
            let view = cx.new(|cx| AppView::new(core.clone(), port, share.clone(), rx, window, cx));
            let v = view.downgrade();
            // Đang chụp mà đóng cửa sổ: hỏi trước, vì thoát app sẽ ngắt lượt chụp.
            window.on_window_should_close(cx, move |_, cx| v.update(cx, |v, cx| v.may_close(cx)).unwrap_or(true));
            view
        }).detach_and_log_err(cx);
    });
    drop(svc);
    drop(server);
    drop(lock);
}
