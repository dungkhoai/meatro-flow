//! Bố cục sơ đồ màn hình: xếp cột theo số bước từ lúc mở app, trong mỗi cột canh màn thẳng với màn dẫn tới nó.
use mflow_core::util::Json;
use serde_json::Value;
use std::collections::{HashMap, VecDeque};

pub const GAP: f32 = 12.; // giữa các trạng thái của một màn
const COL_GAP: f32 = 190.;
const ROW_GAP: f32 = 46.;

/// Một màn cùng mọi trạng thái của nó (chỉ số trong `Data::screens`, màn gốc đứng đầu).
pub struct Node { pub members: Vec<usize>, pub x: f32, pub y: f32, pub w: f32 }
pub struct Edge { pub from: usize, pub to: usize, pub label: String, /// Quay về màn nông hơn hoặc ngang: chỉ vẽ khi chọn màn.
    pub back: bool, /// Vị trí điểm ra trên cạnh phải, 0..1.
    pub slot: f32, /// Khoảng cách tới điểm ra kế bên.
    pub room: f32 }
#[derive(Default)]
pub struct Flow { /// Mỗi ô là một màn.
    pub nodes: Vec<Node>, pub of: HashMap<usize, usize>, pub edges: Vec<Edge>, pub card: (f32, f32), pub size: (f32, f32) }

/// Dịch các ô theo thứ tự cho đủ khoảng cách mà lệch ít nhất so với vị trí mong muốn (gộp khối, bình phương tối thiểu).
fn spread(want: &[f32], step: f32) -> Vec<f32> {
    let mut blocks: Vec<(f32, usize)> = vec![]; // (tổng, số ô)
    for (i, w) in want.iter().enumerate() {
        blocks.push((w - i as f32 * step, 1));
        while blocks.len() > 1 {
            let (b, a) = (blocks[blocks.len() - 1], blocks[blocks.len() - 2]);
            if a.0 / a.1 as f32 <= b.0 / b.1 as f32 { break; }
            blocks.pop();
            *blocks.last_mut().unwrap() = (a.0 + b.0, a.1 + b.1);
        }
    }
    let mut out = Vec::with_capacity(want.len());
    for (sum, n) in blocks { for _ in 0..n { out.push(sum / n as f32 + out.len() as f32 * step); } }
    out
}

impl Flow {
    pub fn new(screens: &[Value], by_id: &HashMap<String, usize>, root: Option<&str>, web: bool, group: Option<&str>) -> Self {
        let card = if web { (300., 240.) } else { (180., 368.) };
        let (mut nodes, mut of) = (vec![], HashMap::new());
        for (i, s) in screens.iter().enumerate().filter(|(_, s)| s.str("parent").is_none() && group.is_none_or(|g| crate::data::group_of(s) == g)) {
            let members: Vec<usize> = std::iter::once(i).chain(s.arr("states").iter().filter_map(|x| by_id.get(x.as_str()?).copied())).collect();
            for m in &members { of.insert(*m, nodes.len()); }
            let n = members.len() as f32;
            nodes.push(Node { w: card.0 * n + GAP * (n - 1.), members, x: 0., y: 0. });
        }
        // Cạnh, gộp nút của mọi trạng thái.
        let mut edges: Vec<Edge> = vec![];
        for (k, n) in nodes.iter().enumerate() {
            for a in n.members.iter().flat_map(|m| screens[*m].arr("actions")) {
                let Some(to) = a.str("to").and_then(|t| by_id.get(t)).and_then(|t| of.get(t)).copied().filter(|t| *t != k) else { continue };
                let label = a.str("label").unwrap_or("");
                if let Some(e) = edges.iter_mut().rev().take_while(|e| e.from == k).find(|e| e.to == to) {
                    if !e.label.split(" · ").any(|l| l == label) { e.label = format!("{} · {label}", e.label); }
                    continue;
                }
                edges.push(Edge { from: k, to, label: label.into(), back: false, slot: 0.5, room: 1. });
            }
        }
        // Độ sâu: từ màn gốc, rồi màn có deep link, rồi các màn không ai dẫn tới.
        let mut out: Vec<Vec<usize>> = vec![vec![]; nodes.len()];
        for e in &edges { out[e.from].push(e.to); }
        let mut depth: Vec<Option<usize>> = vec![None; nodes.len()];
        let run = |start: usize, d: usize, depth: &mut Vec<Option<usize>>| {
            if depth[start].is_some() { return; }
            depth[start] = Some(d);
            let mut q = VecDeque::from([start]);
            while let Some(c) = q.pop_front() { for t in &out[c] { if depth[*t].is_none() { depth[*t] = depth[c].map(|d| d + 1); q.push_back(*t); } } }
        };
        if let Some(r) = root.and_then(|r| by_id.get(r)).and_then(|r| of.get(r)) { run(*r, 0, &mut depth); }
        for k in 0..nodes.len() { if screens[nodes[k].members[0]].str("deepLink").is_some() { run(k, 1, &mut depth); } }
        let mut fed = vec![false; nodes.len()];
        for e in &edges { fed[e.to] = true; }
        for k in 0..nodes.len() { if !fed[k] { run(k, 0, &mut depth); } }
        for k in 0..nodes.len() { run(k, 0, &mut depth); }
        for e in &mut edges { e.back = depth[e.to] <= depth[e.from]; }
        for k in 0..nodes.len() {
            let mut l: Vec<&mut Edge> = edges.iter_mut().filter(|e| e.from == k && !e.back).collect();
            let n = l.len().max(1) as f32;
            for (i, e) in l.iter_mut().enumerate() { (e.slot, e.room) = (0.18 + (i as f32 + 0.5) * 0.62 / n, 0.62 / n); }
        }
        // Xếp cột. Vị trí dọc: nhiều lượt, mỗi lượt kéo màn về trung bình của các màn nối với nó ở cột bên cạnh.
        let mut cols: Vec<Vec<usize>> = vec![];
        for (k, d) in depth.iter().enumerate() { let d = d.unwrap_or(0); if cols.len() <= d { cols.resize(d + 1, vec![]); } cols[d].push(k); }
        let step = card.1 + ROW_GAP;
        for c in &cols { for (i, k) in c.iter().enumerate() { nodes[*k].y = i as f32 * step; } }
        for pass in 0..12 {
            let down = pass % 2 == 0;
            for c in 0..cols.len() {
                let c = if down { c } else { cols.len() - 1 - c };
                let mut l: Vec<(f32, usize)> = cols[c].iter().map(|k| {
                    let near: Vec<f32> = edges.iter().filter(|e| !e.back).filter_map(|e| if down && e.to == *k { Some(nodes[e.from].y + (e.slot - 0.42) * card.1) } else if !down && e.from == *k { Some(nodes[e.to].y - (e.slot - 0.42) * card.1) } else { None }).collect();
                    (if near.is_empty() { nodes[*k].y } else { near.iter().sum::<f32>() / near.len() as f32 }, *k)
                }).collect();
                l.sort_by(|a, b| a.0.total_cmp(&b.0));
                for (y, (_, k)) in spread(&l.iter().map(|x| x.0).collect::<Vec<_>>(), step).into_iter().zip(&l) { nodes[*k].y = y; }
                cols[c] = l.into_iter().map(|x| x.1).collect();
            }
        }
        let top = nodes.iter().map(|n| n.y).fold(f32::MAX, f32::min);
        let mut x = 0.;
        for c in &cols {
            for k in c { nodes[*k].x = x; nodes[*k].y -= top; }
            x += c.iter().map(|k| nodes[*k].w).fold(0., f32::max) + COL_GAP;
        }
        let size = (x - COL_GAP, nodes.iter().map(|n| n.y).fold(0., f32::max) + card.1);
        Self { nodes, of, edges, card, size }
    }
    /// Vị trí thẻ của một màn hoặc trạng thái.
    pub fn place(&self, i: usize) -> Option<(f32, f32)> {
        let n = &self.nodes[*self.of.get(&i)?];
        let k = n.members.iter().position(|m| *m == i)?;
        Some((n.x + k as f32 * (self.card.0 + GAP), n.y))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn layout_keeps_columns_apart() {
        let to = |l: &[&str]| l.iter().map(|t| json!({ "label": t, "to": t })).collect::<Vec<_>>();
        let s = vec![
            json!({ "id": "home", "actions": to(&["a", "b", "c"]) }), json!({ "id": "a", "states": ["a@x"], "actions": to(&["d", "home"]) }), json!({ "id": "a@x", "parent": "a", "actions": [] }),
            json!({ "id": "b", "actions": to(&["d"]) }), json!({ "id": "c", "actions": [] }), json!({ "id": "d", "actions": to(&["b"]) }), json!({ "id": "lone", "actions": [] }),
        ];
        let by: HashMap<String, usize> = s.iter().enumerate().map(|(i, x)| (x["id"].as_str().unwrap().into(), i)).collect();
        let f = Flow::new(&s, &by, Some("home"), false, None);
        assert_eq!(f.nodes.len(), 6);
        assert_eq!(f.edges.iter().filter(|e| e.back).count(), 2); // a → home, d → b
        for (i, a) in f.nodes.iter().enumerate() { for b in &f.nodes[i + 1..] {
            assert!(a.x + a.w <= b.x || b.x + b.w <= a.x || (a.y - b.y).abs() >= f.card.1, "hai màn đè lên nhau");
        } }
        assert!(f.place(2).unwrap().0 > f.place(1).unwrap().0);
    }
    #[test]
    fn spread_is_ordered() {
        assert_eq!(spread(&[0., 0., 0.], 10.), [-10., 0., 10.]);
        assert_eq!(spread(&[0., 100.], 10.), [0., 100.]);
    }
}
