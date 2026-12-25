//! Gắn icon và thông tin phiên bản vào file .exe.
fn main() {
    println!("cargo:rerun-if-changed=../../packaging/icon.ico");
    #[cfg(windows)]
    {
        let mut r = winresource::WindowsResource::new();
        r.set_icon("../../packaging/icon.ico").set("ProductName", "Meatro Flow R").set("FileDescription", "Meatro Flow R");
        r.compile().expect("gắn icon vào .exe");
    }
}
