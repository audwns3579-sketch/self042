/*
  셀프042 — 구글 드라이브로 사진 받기 (Google Apps Script)
  ---------------------------------------------------------------
  아이패드 부스 앱이 인화 사진을 보내면 드라이브에 두 곳으로 저장합니다.
    · "셀프042 QR"   — 손님이 QR 로 받는 곳. 손님마다 폴더 하나(완성 사진 · 스티커 없는 사진 · 찍은 원본 전부)를
                       "링크가 있는 사람 보기"로 열고, 2일 지나면 휴지통으로 옮깁니다(사용자 요청 2026-12-03).
                       QR 은 부스 앱의 get.html(사진 받기 페이지)을 열고, 그 페이지가 doGet 으로 목록과 사진을 받아 갑니다.
    · "셀프042 사진" — 보관용. 손님마다 폴더 하나(프레임 + 원본_01.jpg …). 아이맥의 "Google Drive" 앱으로 이 폴더를 받으면 자동으로 아이맥에 들어옵니다.
                       이곳도 2일 지나면 휴지통으로 옮깁니다(사용자 요청, 2026-11-26). 아이맥의 같은 폴더에서도 같이 사라집니다.

  올리는 법은 셀프042/README.md 의 "구글 드라이브 QR" 을 보세요.
  KEY 는 부스 앱 app.js 의 DRIVE_KEY 와 같아야 합니다.
*/

var SHARE_FOLDER = "셀프042 QR";
var KEEP_FOLDER  = "셀프042 사진";
var KEEP_DAYS    = 2;            // 손님 QR 사진과 보관 폴더를 남겨두는 날 수 (사용자 요청 2일)
var KEY          = "self042";    // 아무나 사진을 올리지 못하게 하는 암호. app.js 의 DRIVE_KEY 와 같게

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    if (body.key !== KEY) return reply({ ok: false, error: "key" });
    // 손님마다 보관 폴더 안에 "251121_143005" 같은 폴더를 하나 만들어 프레임과 원본을 같이 담습니다
    var sub = /^\d{6}_\d{6}$/.test(body.folder || "") ? body.folder : "";
    var keep = sub ? folder(sub, folder(KEEP_FOLDER)) : folder(KEEP_FOLDER);
    // 스티커 없는 프레임과 찍은 원본도 손님 공유 폴더에 같이 넣습니다(사용자 요청 2026-12-03). 보관 폴더에는 예전 이름 그대로
    if (body.plain) {
      var pb = Utilities.newBlob(Utilities.base64Decode(body.img), "image/jpeg", "프레임_낙서없음.jpg");
      keep.createFile(pb);
      if (sub) putShare(shareSub(sub), "2_스티커없음.jpg", pb);
      return reply({ ok: true });
    }
    if (body.orig) {
      var n = ("0" + (parseInt(body.orig, 10) || 0)).slice(-2);
      var ob = Utilities.newBlob(Utilities.base64Decode(body.img), "image/jpeg", "원본_" + n + ".jpg");
      keep.createFile(ob);
      if (sub) putShare(shareSub(sub), "원본_" + n + ".jpg", ob);
      return reply({ ok: true });
    }
    var name = "self042_" + Utilities.formatDate(new Date(), "Asia/Seoul", "yyMMdd_HHmmss") + ".jpg";
    var blob = Utilities.newBlob(Utilities.base64Decode(body.img), "image/jpeg", name);
    keep.createFile(blob.copyBlob().setName(name));
    if (sub) {
      // 손님 폴더에 완성 사진. 좌우 반전·QR 다시 만들기로 또 오면 같은 이름 파일을 바꿔 넣습니다
      var d = shareSub(sub), f = putShare(d, "1_완성.jpg", blob);
      return reply({ ok: true, url: "https://drive.google.com/file/d/" + f.getId() + "/view", folder: d.getId() });
    }
    var f0 = folder(SHARE_FOLDER).createFile(blob);
    f0.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return reply({ ok: true, url: "https://drive.google.com/file/d/" + f0.getId() + "/view" });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

/* 사진 받기 페이지(get.html)가 부릅니다. ?f=손님 폴더 → 사진 목록, ?f=…&i=파일 → 그 사진(base64).
   "셀프042 QR" 바로 아래의 손님 폴더만 읽습니다(다른 드라이브 폴더는 못 읽게). 휴지통에 간 폴더는 "지워졌음"으로 답합니다. */
function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    if (!p.f) return reply({ ok: false, error: "folder" });
    var d = DriveApp.getFolderById(p.f);
    var share = folder(SHARE_FOLDER).getId(), ok = false, ps = d.getParents();
    while (ps.hasNext()) if (ps.next().getId() === share) ok = true;
    if (!ok) return reply({ ok: false, error: "folder" });
    if (d.isTrashed()) return reply({ ok: false, error: "gone" });
    var made = d.getDateCreated().getTime();
    if (p.i) {
      var f = DriveApp.getFileById(p.i), mine = false, fp = f.getParents();
      while (fp.hasNext()) if (fp.next().getId() === d.getId()) mine = true;
      if (!mine || f.isTrashed()) return reply({ ok: false, error: "file" });
      return reply({ ok: true, name: f.getName(), type: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) });
    }
    var list = [], it = d.getFiles();
    while (it.hasNext()) {
      var g = it.next();
      if (!g.isTrashed()) list.push({ id: g.getId(), name: g.getName() });
    }
    list.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
    return reply({ ok: true, made: made, until: made + KEEP_DAYS * 24 * 60 * 60 * 1000, files: list });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}

/* 1시간마다 돌면서 KEEP_DAYS 가 지난 QR 사진을 휴지통으로 옮깁니다. 휴지통에 들어가면 손님 링크가 막힙니다.
   보관용 폴더(KEEP_FOLDER) 안의 손님 폴더·사진도 KEEP_DAYS 가 지나면 휴지통으로 옮깁니다(사용자 요청). 드라이브 휴지통에서 30일 동안은 되살릴 수 있습니다. */
function cleanup() {
  var cut = Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000;
  var it = folder(SHARE_FOLDER).getFiles();
  while (it.hasNext()) {
    var f = it.next();
    if (f.getDateCreated().getTime() < cut) f.setTrashed(true);
  }
  var shared = folder(SHARE_FOLDER).getFolders();   // 손님 공유 폴더(2026-12-03 부터)
  while (shared.hasNext()) {
    var s = shared.next();
    if (s.getDateCreated().getTime() < cut) s.setTrashed(true);
  }
  var keep = folder(KEEP_FOLDER);
  var subs = keep.getFolders();
  while (subs.hasNext()) {
    var d = subs.next();
    if (d.getDateCreated().getTime() < cut) d.setTrashed(true);
  }
  var loose = keep.getFiles();   // 손님 폴더 없이 올라온 옛 사진
  while (loose.hasNext()) {
    var g = loose.next();
    if (g.getDateCreated().getTime() < cut) g.setTrashed(true);
  }
}

/* 처음 한 번만 실행합니다. cleanup 을 1시간마다 돌게 등록합니다. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === "cleanup") ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("cleanup").timeBased().everyHours(1).create();
  folder(SHARE_FOLDER);
  folder(KEEP_FOLDER);
}

/* parent 가 있으면 그 안에서 찾고, 없으면 드라이브 맨 위에서 찾습니다. 없으면 만듭니다. */
function folder(name, parent) {
  var it = parent ? parent.getFoldersByName(name) : DriveApp.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return parent ? parent.createFolder(name) : DriveApp.createFolder(name);
}

/* 손님 공유 폴더: "셀프042 QR/251203_143005". 처음 만들 때 링크가 있는 사람만 볼 수 있게 엽니다 */
function shareSub(sub) {
  var p = folder(SHARE_FOLDER), it = p.getFoldersByName(sub);
  if (it.hasNext()) return it.next();
  var d = p.createFolder(sub);
  d.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return d;
}

/* 같은 이름이 있으면 휴지통으로 보내고 새로 넣습니다(좌우 반전·다시 만들기에서 겹치지 않게) */
function putShare(d, name, blob) {
  var old = d.getFilesByName(name);
  while (old.hasNext()) old.next().setTrashed(true);
  return d.createFile(blob.copyBlob().setName(name));
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
