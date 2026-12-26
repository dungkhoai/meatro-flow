//! Bảng màu (tối, sáng) và các mảnh giao diện nhỏ dùng chung.
use gpui_kit::component::button::{Button, ButtonVariants};
use gpui_kit::component::{Disableable, Icon, Sizable, Theme, ThemeMode};
use gpui_kit::*;
use serde_json::Value;
use std::sync::atomic::{AtomicBool, Ordering};

static LIGHT: AtomicBool = AtomicBool::new(false);
pub fn is_light() -> bool { LIGHT.load(Ordering::Relaxed) }

/// Màu theo giao diện (tối, sáng), bảng màu giống VS Code.
#[derive(Clone, Copy, PartialEq)]
pub struct Color(u32, u32);
impl Color {
    pub fn hex(self) -> u32 { if is_light() { self.1 } else { self.0 } }
    /// Màu này với độ đậm 0..255.
    pub fn a(self, alpha: u32) -> Rgba { rgba((self.hex() << 8) | alpha) }
}
impl From<Color> for Hsla { fn from(c: Color) -> Self { rgb(c.hex()).into() } }
impl From<Color> for Fill { fn from(c: Color) -> Self { rgb(c.hex()).into() } }
impl From<Color> for Background { fn from(c: Color) -> Self { rgb(c.hex()).into() } }

pub const BG: Color = Color(0x1f1f1f, 0xffffff);
pub const CHROME: Color = Color(0x181818, 0xf8f8f8);
pub const SURFACE: Color = Color(0x252526, 0xffffff);
pub const HOVER: Color = Color(0x2a2d2e, 0xf0f0f0);
pub const SELECT: Color = Color(0x37373d, 0xe4e6f1);
pub const LINE: Color = Color(0x2b2b2b, 0xe5e5e5);
pub const BORDER: Color = Color(0x3a3a3a, 0xcecece);
pub const TEXT: Color = Color(0xcccccc, 0x3b3b3b);
pub const STRONG: Color = Color(0xffffff, 0x1f1f1f);
pub const MUTED: Color = Color(0x9d9d9d, 0x616161);
pub const ACCENT: Color = Color(0x4daafc, 0x005fb8);
pub const SOLID: Color = Color(0x0e70c0, 0x005fb8);
/// Chữ trên nền SOLID.
pub const ON: Color = Color(0xffffff, 0xffffff);
pub const WARN: Color = Color(0xd7a72b, 0x895503);
pub const DANGER: Color = Color(0xf4766f, 0xb01011);
pub const OK: Color = Color(0x89d185, 0x2e7d32);
pub const STATE: Color = Color(0xc08ee0, 0x7b3fa0);
/// Màn đang xem lướt trong chuỗi, để khác màn đang theo luồng (ACCENT).
pub const PICK: Color = Color(0xff5fb0, 0xc2187a);
pub const RED: Color = Color(0xc4312f, 0xc4312f);

/// Đổi giao diện sáng/tối, chỉnh màu của ô nhập, nút, dropdown theo bảng màu trên.
pub fn apply_theme(light: bool, cx: &mut App) {
    LIGHT.store(light, Ordering::Relaxed);
    Theme::change(if light { ThemeMode::Light } else { ThemeMode::Dark }, None, cx);
    Theme::update(cx, |t| {
        t.font_size = px(13.);
        t.radius = px(4.);
        let c = &mut t.colors;
        (c.background, c.foreground, c.border, c.input) = (BG.into(), TEXT.into(), BORDER.into(), BORDER.into());
        (c.popover, c.popover_foreground, c.muted_foreground, c.ring) = (SURFACE.into(), TEXT.into(), MUTED.into(), ACCENT.into());
        (c.primary, c.primary_foreground, c.button_primary, c.button_primary_foreground) = (SOLID.into(), ON.into(), SOLID.into(), ON.into());
        (c.button_primary_hover, c.button_primary_active) = (SOLID.a(0xd0).into(), SOLID.a(0xb0).into());
        (c.title_bar, c.title_bar_border) = (CHROME.into(), LINE.into());
    });
}

pub fn text(s: impl Into<SharedString>, color: Color) -> Div { div().text_color(color).child(s.into()) }
/// Một dòng, dài quá thì cắt bằng "…".
pub fn line(s: impl Into<SharedString>, color: Color) -> Div { text(s, color).overflow_hidden().whitespace_nowrap().text_ellipsis() }
pub fn small(s: impl Into<SharedString>, color: Color) -> Div { text(s, color).text_size(px(12.)) }
pub fn mono(s: impl Into<SharedString>, color: Color) -> Div { text(s, color).font_family(MONO).text_size(px(12.)) }
pub const MONO: &str = if cfg!(target_os = "macos") { "Menlo" } else if cfg!(windows) { "Consolas" } else { "DejaVu Sans Mono" };
pub fn chip(s: impl Into<SharedString>, color: Color) -> Div {
    div().flex_none().px(px(6.)).rounded(px(8.)).text_size(px(11.)).line_height(px(16.)).bg(color.a(0x28)).text_color(color).child(s.into())
}
pub fn heading(s: impl Into<SharedString>) -> Div { text(s, MUTED).text_size(px(11.)).font_weight(FontWeight::SEMIBOLD).pt(px(14.)).pb(px(6.)) }
pub fn title(s: impl Into<SharedString>) -> Div { text(s, STRONG).text_size(px(16.)).font_weight(FontWeight::SEMIBOLD) }
pub fn icon(name: &str) -> Icon { Icon::empty().path(format!("icons/{name}.svg")) }
pub fn row() -> Div { div().flex().items_center() }
pub fn col() -> Div { div().flex().flex_col() }
pub fn grow() -> Div { div().flex_1() }

pub fn btn(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Button { Button::new(id).label(label).small().outline() }
pub fn main_btn(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Button { Button::new(id).label(label).small().primary() }
pub fn danger_btn(id: impl Into<ElementId>, label: impl Into<SharedString>) -> Button { Button::new(id).label(label).small().danger() }
/// Nút chụp lại, mở màn: tắt khi đang ở chế độ client.
pub fn no_capture(b: Button, client: bool) -> Button { if client { b.disabled(true).tooltip(tr!("Capturing is not available in client mode", "Chế độ client không chụp lại được")) } else { b } }
/// Nút chỉ có hình; `label` hiện khi rê chuột.
pub fn icon_btn(id: impl Into<ElementId>, name: &str, label: &'static str) -> Button { Button::new(id).icon(icon(name)).ghost().small().tooltip(label).accessibility_label(label) }
pub fn link(id: impl Into<ElementId>, s: impl Into<SharedString>) -> Stateful<Div> {
    div().id(id).text_color(ACCENT).cursor_pointer().hover(|s| s.underline()).child(s.into())
}
/// Nút chọn một trong nhiều.
pub fn pill(id: impl Into<ElementId>, s: impl Into<SharedString>, on: bool) -> Stateful<Div> {
    let s: SharedString = s.into();
    div().id(id).role(Role::Button).aria_label(s.clone()).px(px(10.)).py(px(3.)).rounded(px(12.)).border_1().border_color(if on { SOLID } else { BORDER }).bg(if on { SOLID.a(0xff) } else { rgba(0) }).text_color(if on { ON } else { TEXT })
        .cursor_pointer().text_size(px(12.)).child(s)
}
pub fn tab(id: impl Into<ElementId>, s: impl Into<SharedString>, on: bool) -> Stateful<Div> {
    let s: SharedString = s.into();
    div().id(id).role(Role::Tab).aria_label(s.clone()).px(px(10.)).py(px(7.)).cursor_pointer().border_b_1().border_color(if on { ACCENT.a(0xff) } else { rgba(0) }).text_color(if on { STRONG } else { MUTED }).hover(|s| s.text_color(STRONG)).child(s)
}
/// Thanh đầu trang: cao như nhau ở mọi trang.
pub fn page_bar() -> Div { row().flex_none().flex_wrap().gap_x(px(12.)).gap_y(px(4.)).min_h(px(40.)).px(px(14.)).py(px(6.)).border_b_1().border_color(LINE) }
pub fn page_title(s: impl Into<SharedString>) -> Div { text(s, STRONG).flex_none().font_weight(FontWeight::SEMIBOLD) }
/// Các nút liền nhau, chọn một: (id, nhãn, đang chọn, khi bấm).
pub fn seg<const N: usize, F: Fn(&ClickEvent, &mut Window, &mut App) + 'static>(l: [(&'static str, &'static str, bool, F); N]) -> Div {
    div().flex_none().flex().rounded(px(4.)).border_1().border_color(BORDER).overflow_hidden().children(l.into_iter().enumerate().map(|(i, (id, label, on, f))| {
        let b = div().id(id).role(Role::Button).aria_label(label).px(px(11.)).py(px(2.)).text_size(px(12.)).cursor_pointer().child(label).on_click(f);
        let b = if i > 0 { b.border_l_1().border_color(BORDER) } else { b };
        if on { b.bg(SOLID).text_color(ON) } else { b.bg(SURFACE).text_color(TEXT).hover(|s| s.bg(HOVER)) }
    }))
}
pub fn sid(s: impl Into<String>) -> ElementId { ElementId::Name(SharedString::from(s.into())) }

pub fn when_text(v: Option<&str>) -> String { v.map(mflow_core::util::local_time).unwrap_or_default() }
pub fn pct(r: f64) -> String { format!("{:.*}%", if r > 0. && r < 0.001 { 3 } else if r < 0.1 { 2 } else { 1 }, r * 100.) }
pub fn at<'a>(v: &'a Value, path: &str) -> Option<&'a str> { v.pointer(path).and_then(Value::as_str) }
pub fn count(v: &Value, path: &str) -> u64 { v.pointer(path).and_then(Value::as_u64).unwrap_or(0) }
