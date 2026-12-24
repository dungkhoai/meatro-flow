// Danh sách lệnh `mflow` cho trang Hướng dẫn trong app. Test đối chiếu với cli/mflow.mjs, nên thêm lệnh hoặc
// tham số ở đó thì phải ghi vào đây. Trong ví dụ, {screen} được thay bằng một màn có thật của project đang mở.
//
// ex: [lệnh, chú thích?]. warn: điều dễ gây mất dữ liệu.
const CLEARS = 'Android/iOS: xóa dữ liệu app trên máy đang nối trước khi chạy (phải đăng nhập lại).';

export const COMMAND_GROUPS = [
  { title: 'Bắt đầu', items: [
    { cmd: 'init', usage: 'init --platform <android|ios|web> …', about: 'Tạo thư mục .mflow/ trong app và thêm app vào danh sách project.',
      opts: [['--platform', 'android, ios hoặc web'], ['--app-id', 'Android/iOS: id của app'], ['--url', 'web: địa chỉ khi chạy thử'], ['--name', 'tên hiện trong app']],
      ex: [['mflow init --platform android --app-id com.vidu.app'], ['mflow init --platform web --url http://localhost:5173']] },
    { cmd: 'projects', usage: 'projects [add <thư mục> | remove <id>]', about: 'Xem, thêm hoặc bỏ project trong danh sách của app. Bỏ khỏi danh sách không xóa dữ liệu.',
      ex: [['mflow projects'], ['mflow projects add .', 'thêm thư mục đang đứng'], ['mflow projects remove <id>']] },
    { cmd: 'status', usage: 'status', about: 'Tóm tắt project: lượt chụp gần nhất, task đang mở và chờ kiểm tra, màn cần chụp lại, lỗi bản đồ.', ex: [['mflow status']] },
    { cmd: 'guide', usage: 'guide [<mục>]', about: 'Tài liệu chi tiết: cách khai báo màn, viết mock, mẫu code Android/iOS/web, chụp ảnh, sửa task.', ex: [['mflow guide', 'xem các mục'], ['mflow guide screens-yaml', 'cú pháp khai báo màn hình']] },
  ] },
  { title: 'Bản đồ màn hình', items: [
    { cmd: 'show', usage: 'show <màn>', about: 'Mọi thứ về một màn: file khai báo, đường đi, vào từ đâu, nút, trạng thái, ảnh, task.', ex: [['mflow show {screen}']] },
    { cmd: 'path', usage: 'path <màn>', about: 'Các bước bấm để tới màn đó.', opts: [['--yaml', 'in ra flow Maestro']], ex: [['mflow path {screen}'], ['mflow path {screen} --yaml']] },
    { cmd: 'validate', usage: 'validate [<màn…>]', about: 'Kiểm tra lỗi trong bản đồ. Chạy sau mỗi lần sửa file .mflow/. Có tên màn thì cảnh báo chỉ in của màn đó.', opts: [['--code', 'đối chiếu id nút với source code']], ex: [['mflow validate --code'], ['mflow validate {screen} --code']] },
    { cmd: 'open', usage: 'open <màn>', about: 'Chạy app tới đúng màn đó rồi dừng để bạn bấm tay.', warn: CLEARS,
      opts: [['--device', 'chọn máy'], ['--record', 'ghi API thật đi qua vào bộ mock này (project có app.mock)'], ['--target', 'địa chỉ API thật khi ghi']], ex: [['mflow open {screen}']] },
    { cmd: 'split', usage: 'split', about: 'Tách khối screens: trong screens.yaml thành mỗi màn một file ở .mflow/screens/.', opts: [['--by-group', 'xếp vào thư mục con theo nhóm']], ex: [['mflow split'], ['mflow split --by-group']] },
    { cmd: 'graph', usage: 'graph', about: 'Xuất toàn bộ bản đồ, ảnh và task ra JSON để dùng ở công cụ khác.', opts: [['--out', 'ghi ra file']], ex: [['mflow graph --out graph.json']] },
  ] },
  { title: 'Chụp ảnh', items: [
    { cmd: 'capture', usage: 'capture <màn…> | --stale | --changed | --all', about: 'Chạy tới từng màn, chụp ảnh và so với bản trước. Mỗi lần chạy là một lượt chụp (R-…).', warn: CLEARS,
      opts: [['--stale', 'chỉ màn cần chụp lại: code đã sửa, chưa có ảnh hoặc lượt trước lỗi'], ['--changed', 'chỉ màn bị ảnh hưởng bởi thay đổi trong git'], ['--base', 'dùng với --changed: so với nhánh hoặc commit này'], ['--all', 'mọi màn'],
        ['--dry-run', 'chỉ xem sẽ chụp màn nào, không chạy'], ['--build', 'build và cài app trước (app.build)'], ['--label', 'đặt tên cho lượt chụp'], ['--device', 'chọn máy'], ['--devices', 'chia cho nhiều máy chạy song song: auto hoặc id1,id2'], ['--workers', 'web: số trình duyệt chạy song song (mặc định 4)'], ['--verbose', 'in cả log Maestro và build']],
      ex: [['mflow capture --stale --dry-run', 'xem trước, không chạm vào máy'], ['mflow capture --stale'], ['mflow capture {screen}'], ['mflow capture --all --label "Trước khi release"']] },
    { cmd: 'runs', usage: 'runs [<R-id>]', about: 'Danh sách lượt chụp, hoặc chi tiết một lượt: màn nào đổi, màn nào lỗi.', ex: [['mflow runs']] },
    { cmd: 'versions', usage: 'versions <màn>', about: 'Các bản ảnh đã chụp của một màn.', ex: [['mflow versions {screen}']] },
    { cmd: 'diff', usage: 'diff <màn> [<vA>] [<vB>]', about: 'So hai bản ảnh, xuất ảnh tô đỏ chỗ khác. Không ghi bản thì so bản trước với bản hiện tại.', ex: [['mflow diff {screen}'], ['mflow diff {screen} v1 v3']] },
  ] },
  { title: 'Task', items: [
    { cmd: 'note', usage: 'note <màn> "<nội dung>"', about: 'Ghi một task lên màn hình.',
      opts: [['--type', 'bug, design, copy hoặc question'], ['--element', 'id nút liên quan'], ['--region', 'vùng trên ảnh x,y,w,h, tỉ lệ 0..1'], ['--author', 'tên người ghi']], ex: [['mflow note {screen} "Nút bị lệch" --type design'], ['mflow note {screen} "Sai màu" --region 0.1,0.6,0.8,0.1']] },
    { cmd: 'notes', usage: 'notes', about: 'Danh sách task.', opts: [['--screen', 'chỉ một màn'], ['--status', 'open, in_progress, review hoặc done']], ex: [['mflow notes --status open']] },
    { cmd: 'task', usage: 'task <N-id>', about: 'Đủ thông tin để sửa một task: nội dung, file và dòng code, đường đi, ảnh vùng lỗi.', ex: [['mflow task N-1']] },
    { cmd: 'next', usage: 'next', about: 'Task tiếp theo cần làm: task đang làm trước, rồi tới task mở cũ nhất.', opts: [['--screen', 'chỉ một màn'], ['--type', 'chỉ một loại']], ex: [['mflow next']] },
    { cmd: 'resolve', usage: 'resolve <N-id> "<đã sửa gì>"', about: 'Báo đã sửa xong, chuyển task sang chờ kiểm tra.', opts: [['--author', 'tên người sửa']], ex: [['mflow resolve N-1 "Căn lại nút theo lề 16dp"']] },
    { cmd: 'note-status', usage: 'note-status <N-id> <trạng thái>', about: 'Đổi trạng thái task: open, in_progress, review, done.', ex: [['mflow note-status N-1 done']] },
  ] },
  { title: 'Mock API', items: [
    { cmd: 'mock', usage: 'mock', about: 'Các bộ mock, API trong mỗi bộ và nơi dùng.', ex: [['mflow mock']] },
    { cmd: 'mock serve', usage: 'mock serve', about: 'Chạy server mock để thử tay.', opts: [['--port', 'cổng']], ex: [['mflow mock serve']] },
    { cmd: 'mock record', usage: 'mock record <bộ>', about: 'App gọi API thật qua server này, response được lưu vào bộ mock.', opts: [['--target', 'địa chỉ API thật']], ex: [['mflow mock record <bộ> --target https://api.vidu.com']] },
  ] },
  { title: 'Hệ thống', items: [
    { cmd: 'serve', usage: 'serve', about: 'Chạy phần lõi của app trên trình duyệt. App Meatro Flow đã tự chạy, thường không cần dùng.',
      opts: [['--port', 'cổng (mặc định 4600)'], ['--host', 'địa chỉ (mặc định 127.0.0.1, chỉ máy này)'], ['--jobs', 'cho bấm Chụp lại'], ['--devices', 'máy dùng để chụp'], ['--workers', 'web: số trình duyệt song song'], ['--watch', 'tự chụp mỗi khi sửa code; cũng xóa dữ liệu app trên máy']], ex: [['mflow serve --jobs']] },
    { cmd: 'clean', usage: 'clean', about: 'Giảm dung lượng .mflow/. Không có --yes thì chỉ xem trước.', warn: 'Có --yes là xóa thật, không lấy lại được.',
      opts: [['--keep', 'giữ mấy bản ảnh mỗi màn (mặc định 3)'], ['--runs', 'giữ log lỗi của mấy lượt (mặc định 3)'], ['--only', 'chỉ dọn mục này: twins (ảnh trùng), versions (ảnh cũ), logs, temp, qc (ảnh QC đã xong), unused (ảnh không còn dùng)'], ['--yes', 'xóa thật']], ex: [['mflow clean', 'xem trước']] },
    { cmd: 'version', usage: 'version', about: 'Phiên bản đang dùng.', ex: [['mflow version']] },
  ] },
];

/** Tham số dùng được với hầu hết lệnh. */
export const COMMON_OPTS = [['--dir', 'thư mục app, khi không đứng sẵn trong đó'], ['--json', 'in JSON thay cho chữ (lệnh xem, chụp và task)'], ['--help', 'in danh sách lệnh']];
