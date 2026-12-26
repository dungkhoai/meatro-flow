//! Lõi của Meatro Flow. Dữ liệu của mỗi app nằm ở `~/.meatro-flow/projects/<id>/`, ngoài source code (xem `registry`).
#[macro_use]
pub mod lang;
pub mod capture;
pub mod devices;
pub mod files;
pub mod graph;
pub mod guide;
pub mod http;
pub mod hub;
pub mod init;
pub mod jobs;
pub mod kit;
pub mod mcp;
pub mod mock;
pub mod mock_server;
pub mod ops;
pub mod path;
pub mod proc;
pub mod project;
pub mod qc;
pub mod registry;
pub mod remote;
pub mod screens;
pub mod service;
pub mod share;
pub mod storage;
pub mod task;
pub mod util;
pub mod validate;
pub mod versions;
mod web;
pub mod yaml;

pub use anyhow::{Error, Result, anyhow, bail};
