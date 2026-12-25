# Version chung của bản Rust, đọc từ Cargo.toml. Dùng: . packaging/version.sh
VERSION=$(sed -n 's/^version = "\(.*\)"/\1/p' Cargo.toml | head -1)
