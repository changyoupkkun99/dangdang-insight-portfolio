// 댕댕 인사이트 발표 자료 (12/24). node build.js → dangdang-insight.pptx
const path = require("path");
const pptxgen = require("pptxgenjs");
const { applyTheme } = require(path.join(process.env.PPTX_SKILL, "scripts/apply_theme.js"));

const IMG = (n) => path.join(__dirname, "img", n);
const OUT = path.join(__dirname, "dangdang-insight.pptx");

const THEME = {
  name: "Dangdang Insight",
  headFontFace: "Apple SD Gothic Neo",
  bodyFontFace: "Apple SD Gothic Neo",
  colors: {
    dk1: "202020", lt1: "FFFFFF", dk2: "666666", lt2: "F5F5F5",
    accent1: "CF4058", // 로고 왕관의 장미색: 한 장에 한 곳만
    accent2: "FEF8EA", // 모찌 크림
    accent3: "3A3A3A", accent4: "9A9A9A", accent5: "E6E6E6", accent6: "D9D9D9",
    hlink: "202020", folHlink: "666666",
  },
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.title = "댕댕 인사이트 — 최종 관통 프로젝트 발표";
pres.author = "대전 6반 이희철 · 이창엽";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const C = pres.SchemeColor;
const W = 13.333;
const X0 = 0.6, CW = 12.133; // 본문 왼쪽과 너비

// ---------- 레이아웃 ----------
pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: C.text1 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.8, y: 2.05, w: 7.4, h: 1.15, fontSize: 54, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: 0.8, y: 3.3, w: 7.4, h: 0.6, fontSize: 22, color: C.background1, valign: "top", align: "left", margin: 0 }, text: "" } },
  ],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  margin: [0.4, 0.6, 0.6, 0.6],
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: X0, y: 0.42, w: CW, h: 0.72, fontSize: 34, bold: true, color: C.text1, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { placeholder: { options: { name: "body", type: "body", x: X0, y: 1.14, w: CW, h: 0.42, fontSize: 16, color: C.text2, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { image: { x: X0, y: 6.93, w: 0.3, h: 0.3, path: IMG("logo.png") } },
    { text: { text: "댕댕 인사이트", options: { x: 0.98, y: 6.93, w: 2.5, h: 0.3, fontSize: 10, color: C.text2, valign: "middle", margin: 0 } } },
  ],
  slideNumber: { x: 12.23, y: 6.93, w: 0.5, h: 0.3, fontSize: 10, color: C.text2, align: "right", margin: 0 },
});

// ---------- 그리기 도구 ----------
let uid = 0;
const nm = (s) => `${s}-${++uid}`;
function card(s, x, y, w, h, fill = C.background2, r = 0.22) {
  s.addShape(pres.ShapeType.roundRect, { x, y, w, h, rectRadius: r, fill: { color: fill }, line: { type: "none" }, objectName: nm("card") });
}
function text(s, t, o) {
  s.addText(t, Object.assign({ isTextBox: true, margin: 0, valign: "top", color: C.text1, fontSize: 16, objectName: nm("text") }, o));
}
function pill(s, t, x, y, w, opt = {}) {
  s.addText(t, {
    isTextBox: true, shape: pres.ShapeType.roundRect, rectRadius: 0.17, x, y, w, h: 0.34, margin: 0,
    align: "center", valign: "middle", fontSize: opt.size || 11, bold: !!opt.bold,
    color: opt.color || C.text1, fill: { color: opt.fill || C.background2 }, line: { type: "none" }, objectName: nm("pill"),
  });
}
function num(s, n, x, y, d = 0.5, fill = C.text1, color = C.background1) {
  s.addText(String(n), {
    isTextBox: true, shape: pres.ShapeType.ellipse, x, y, w: d, h: d, margin: 0, align: "center", valign: "middle",
    fontSize: Math.round(d * 30), bold: true, color, fill: { color: fill }, line: { type: "none" }, objectName: nm("num"),
  });
}
function stat(s, x, y, w, h, value, label, o = {}) {
  card(s, x, y, w, h, o.fill || C.background2);
  text(s, value, { x: x + 0.3, y: y + 0.22, w: w - 0.6, h: h * 0.5, fontSize: o.size || 40, bold: true, color: o.color || C.text1, valign: "bottom" });
  text(s, label, { x: x + 0.3, y: y + 0.26 + h * 0.5, w: w - 0.6, h: h * 0.5 - 0.4, fontSize: o.labelSize || 14, color: C.text2 });
}
function featureRows(s, rows, x, y, w, rowH, gap, d = 0.5) {
  rows.forEach(([head, body], i) => {
    const yy = y + i * (rowH + gap);
    card(s, x, yy, w, rowH);
    num(s, i + 1, x + 0.25, yy + (rowH - d) / 2, d);
    text(s, [
      { text: head, options: { bold: true, fontSize: 17, breakLine: true } },
      { text: body, options: { fontSize: 14, color: C.text2 } },
    ], { x: x + 0.25 + d + 0.25, y: yy + 0.15, w: w - d - 0.75, h: rowH - 0.3, valign: "middle", paraSpaceAfter: 2 });
  });
}
function bullets(items, size = 15) {
  return items.map((t, i) => ({ text: t, options: { bullet: { indent: 16 }, fontSize: size, breakLine: i < items.length - 1, paraSpaceAfter: 6 } }));
}
function exampleTag(s, x, y) { pill(s, "예시 데이터", x, y, 1.15, { fill: C.text1, color: C.background1, size: 10 }); }
function content(section, title, sub) {
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: section });
  s.addText(title, { placeholder: "title" });
  if (sub) s.addText(sub, { placeholder: "body" });
  return s;
}

// ================= 1. 표지 =================
pres.addSection({ title: "시작" });
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "시작" });
  s.addText("댕댕 인사이트", { placeholder: "title" });
  s.addText("내 걸음 데이터로 보는 나의 걷기 습관", { placeholder: "body" });
  text(s, "SSAFY 16기 데이터 트랙 최종 관통 프로젝트 · 대전 6반 · 이희철 · 이창엽", { x: 0.8, y: 4.15, w: 7.4, h: 0.35, fontSize: 14, color: C.accent4 });
  text(s, "2026. 12. 24", { x: 0.8, y: 4.5, w: 7.4, h: 0.35, fontSize: 14, color: C.accent4 });
  const chips = ["Vue", "Django", "Kafka", "Flink", "Spark", "Airflow", "HDFS", "Elasticsearch", "pgvector", "Claude"];
  let cx = 0.8, cy = 5.35;
  chips.forEach((c) => {
    const w = 0.34 + c.length * 0.1;
    if (cx + w > 8.4) { cx = 0.8; cy += 0.46; }
    pill(s, c, cx, cy, w, { fill: C.accent3, color: C.background1, size: 11 });
    cx += w + 0.12;
  });
  card(s, 8.75, 1.55, 3.85, 3.85, C.accent2, 0.45);
  s.addImage({ path: IMG("logo.png"), x: 9.1, y: 1.9, w: 3.15, h: 3.15, altText: "댕댕 인사이트 로고: 왕관 쓴 모찌가 돋보기를 문 그림", objectName: "logo" });
  s.addNotes("댕댕 인사이트는 만보기 앱 댕댕워커즈 사용자가 앱과 같은 계정으로 로그인해서, 자기 걸음 통계와 또래 비교, AI 요약을 보는 웹 서비스입니다. 가상 데이터가 아니라 실제 앱 기록으로 만들었고, 지금 OCI 서버에서 돌고 있습니다.");
}

// ================= 2. 문제 =================
pres.addSection({ title: "문제와 해결" });
{
  const s = content("문제와 해결", "앱은 오늘 걸음만 알려 줘요", "댕댕워커즈 사용자는 숫자는 보지만, 자기 걷기 습관은 알기 어려워요");
  card(s, X0, 1.85, 4.6, 3.85);
  text(s, "지금 앱에서 보이는 것", { x: X0 + 0.35, y: 2.15, w: 3.9, h: 0.45, fontSize: 18, bold: true });
  text(s, bullets(["오늘 걸음 수", "이번 주 막대그래프", "같이 걷는 친구와 친밀도"], 16), { x: X0 + 0.35, y: 2.75, w: 3.9, h: 1.6 });
  text(s, "남과 비교한 내 위치,\n요일·시간대 습관은 안 보여요", { x: X0 + 0.35, y: 4.55, w: 3.9, h: 0.9, fontSize: 15, color: C.text2 });
  const qs = ["나는 또래보다 많이 걷는 편일까?", "주말엔 평일보다 덜 걸을까?", "하루 중 언제 제일 많이 걸을까?"];
  qs.forEach((q, i) => {
    const y = 1.85 + i * 1.35;
    card(s, 5.55, y, 7.18, 1.15);
    num(s, i + 1, 5.85, y + 0.3, 0.55);
    text(s, q, { x: 6.7, y: y + 0.2, w: 5.8, h: 0.75, fontSize: 21, bold: true, valign: "middle" });
  });
  s.addText("실제 걸음 기록 + 같은 앱 사용자 전체의 분포로 이 세 질문에 답해요", {
    isTextBox: true, shape: pres.ShapeType.roundRect, rectRadius: 0.3, x: X0, y: 6.0, w: CW, h: 0.6, margin: 0,
    align: "center", valign: "middle", fontSize: 17, bold: true, color: C.background1, fill: { color: C.text1 }, line: { type: "none" }, objectName: "answer",
  });
  s.addNotes("앱 화면은 오늘 걸음과 이번 주 그래프까지만 보여 줍니다. 그래서 내가 또래보다 많이 걷는지, 주말에 덜 걷는지, 언제 걷는지는 알 수 없습니다. 이 세 질문에 실제 기록과 같은 앱 사용자 전체 분포로 답하는 것이 목표였습니다.");
}

// ================= 3. 해결 =================
{
  const s = content("문제와 해결", "로그인 한 번으로 보는 내 걷기 습관", "앱과 같은 Google·Apple 계정으로 들어와요. 계정이 없어도 예시로 둘러볼 수 있어요");
  const hw = 4.8 * 1268 / 936;
  s.addImage({ path: IMG("home-top.png"), x: X0, y: 1.85, w: hw, h: 4.8, altText: "내 통계 화면 윗부분: 별명과 세 줄 요약, 같이 걸은 친구 다섯 마리, 28일·시간대 그래프", objectName: "home-top" });
  exampleTag(s, X0 + hw * 0.44, 2.52);
  featureRows(s, [
    ["내 통계", "평균, 연속 일수, 평일·주말, 시간대"],
    ["또래 비교", "7일 이상 걸은 앱 사용자 중 내 위치"],
    ["AI 요약", "숫자를 2~3줄로, 꺼지면 규칙 문장으로"],
    ["최애 캐릭터 · 검색 · 질문", "같이 걸은 친구, 낱말 검색, 근거 있는 답"],
  ], X0 + hw + 0.3, 1.85, CW - hw - 0.3, 1.05, 0.2);
  s.addNotes("로그인하면 내 통계 한 장이 나옵니다. 맨 위에는 걷기 별명과 세 줄 요약, 하루 평균과 연속 일수가 있고, 앱에서 같이 걸은 친구들이 그 아래를 걸어갑니다. 그다음이 28일 그래프와 시간대이고, 막대를 누르면 그날의 시간대로 바뀝니다. 더 내려가면 또래 비교, 12주 추이, 걸음 소울메이트가 나옵니다. 계정이 없는 분은 로그인 화면의 예시로 둘러보기로 같은 화면을 볼 수 있습니다. 화면은 발표용 예시 데이터입니다.");
}

// ================= 4. 데이터 =================
pres.addSection({ title: "데이터와 파이프라인" });
{
  const s = content("데이터와 파이프라인", "가상 데이터 대신 실제 앱 기록을 써요", "운영 DB에서 60초마다 바뀐 행만 읽어 와요 (12/22 기준)");
  const st = [["133", "활성 계정"], ["2,151", "하루 걸음 행"], ["42,616", "15분 걸음 행"], ["60초", "수집 주기"]];
  st.forEach(([v, l], i) => stat(s, X0 + i * (2.846 + 0.25), 1.85, 2.846, 1.75, v, l, { size: 40 }));
  card(s, X0, 3.85, 5.94, 2.8);
  text(s, "어떻게 받나", { x: X0 + 0.35, y: 4.12, w: 5.2, h: 0.45, fontSize: 18, bold: true });
  text(s, bullets(["운영 DB 읽기 전용 계정, 필요한 열만 SELECT", "updated_at 체크포인트로 바뀐 행만", "회원 · 걸음 · 공개 닉네임만 읽음", "하루 8만 보가 넘는 기록은 통계에서 제외"]), { x: X0 + 0.35, y: 4.7, w: 5.25, h: 1.8 });
  card(s, X0 + 6.19, 3.85, 5.94, 2.8);
  text(s, "어떻게 지키나", { x: X0 + 6.54, y: 4.12, w: 5.2, h: 0.45, fontSize: 18, bold: true });
  text(s, bullets(["처리방침에 '통계 웹 서비스' 한 줄 추가", "UID 대신 HMAC 가명 키로만 저장", "생일 · 성별은 목적 밖이라 쓰지 않음"]), { x: X0 + 6.54, y: 4.7, w: 5.25, h: 1.8 });
  s.addNotes("12월 11일 기획 때는 처리방침 때문에 가상 데이터를 쓰려 했는데, 처리방침에 통계 웹 서비스를 추가하고 실제 기록으로 바꿨습니다. 원천 DB는 필요한 열만 읽는 전용 계정으로 읽고, 사용자 UID는 HMAC 가명 키로만 저장합니다. 하루 8만 보가 넘어 운영 앱이 의심스럽다고 표시한 날은 원본에는 두고 평균, 최고 기록, 검색에서 뺍니다. 지금은 하루가 해당됩니다.");
}

// ================= 5. 전체 구조 =================
{
  const s = content("데이터와 파이프라인", "한 서버에서 도는 데이터 흐름", "실시간(60초)과 일 배치(03:30)가 같은 서비스 DB로 모여요");
  const h = 4.95, w = h * 3200 / 1820;
  s.addImage({ path: IMG("pipeline.png"), x: (W - w) / 2, y: 1.75, w, h, altText: "데이터 흐름: 운영 DB → 수집기 → Kafka → Flink → PostgreSQL, Airflow·Spark·HDFS 일 배치, Elasticsearch 색인, Django API와 Vue 화면, Claude 요약", objectName: "diagram" });
  s.addNotes("전체 구조입니다. 위쪽 줄이 60초 실시간 흐름이고, 아래가 매일 새벽 3시 30분 배치입니다. 둘 다 같은 PostgreSQL insight 스키마로 모이고, Django는 이 표를 읽기만 합니다. 모든 서비스는 OCI 서버 한 대에 메모리 상한을 걸어 운영 앱 옆에서 돌아갑니다.");
}

// ================= 6. 스트림 =================
{
  const s = content("데이터와 파이프라인", "60초마다 앱 기록이 화면까지 흘러요", "숫자는 실제 파이프라인 화면 (12/22 11:34)");
  const boxes = [
    ["수집기", "Python", "95,143", "보낸 메시지"],
    ["Kafka", "insight.* 토픽 3개 · 7일", "95,143", "끝 오프셋 합"],
    ["Flink SQL", "정제 · upsert", "44,767", "서비스 원본 행"],
    ["Elasticsearch", "nori 한국어 색인", "2,150", "색인 문서"],
  ];
  const bw = 2.65, gap = 0.51;
  boxes.forEach(([n, t, v, l], i) => {
    const x = X0 + i * (bw + gap);
    card(s, x, 1.85, bw, 2.05);
    text(s, n, { x: x + 0.25, y: 2.05, w: bw - 0.5, h: 0.4, fontSize: 18, bold: true });
    text(s, t, { x: x + 0.25, y: 2.45, w: bw - 0.5, h: 0.3, fontSize: 12, color: C.text2 });
    text(s, v, { x: x + 0.25, y: 2.85, w: bw - 0.5, h: 0.55, fontSize: 30, bold: true });
    text(s, l, { x: x + 0.25, y: 3.4, w: bw - 0.5, h: 0.3, fontSize: 12, color: C.text2 });
    if (i < boxes.length - 1) s.addShape(pres.ShapeType.line, { x: x + bw + 0.1, y: 2.875, w: gap - 0.2, h: 0, line: { color: THEME.colors.accent4, width: 1.5, endArrowType: "triangle" }, objectName: nm("arrow") });
  });
  const notes = [
    ["다시 보내도 같은 결과", "Kafka에 플러시한 뒤에만 체크포인트를 옮기고, 겹쳐 보낸 5분은 upsert로 흡수해요"],
    ["멈춰도 이어서", "Flink는 30초 체크포인트에서 다시 시작하고, 작업이 없으면 제출기가 다시 올려요"],
    ["탈퇴는 바로 반영", "앱에서 계정을 지우면 트리거가 insight 표와 AI 요약을, 색인기가 검색 문서를 지워요"],
  ];
  notes.forEach(([h, b], i) => {
    const x = X0 + i * (3.878 + 0.25);
    card(s, x, 4.2, 3.878, 2.45);
    text(s, h, { x: x + 0.3, y: 4.45, w: 3.28, h: 0.4, fontSize: 17, bold: true });
    text(s, b, { x: x + 0.3, y: 4.95, w: 3.28, h: 1.55, fontSize: 16, color: C.text2 });
  });
  s.addNotes("실시간 흐름입니다. 수집기가 60초마다 바뀐 행을 Kafka 토픽 세 개로 보내고, Flink SQL이 요일·시간대 같은 값을 붙여 PostgreSQL에 upsert합니다. 색인기는 하루 기록을 한국어 문장으로 만들어 Elasticsearch에 넣습니다. 같은 구간을 다시 보내도 결과가 같도록 만들었습니다. 색인 문서가 하루 걸음 행보다 하나 적은 것은 8만 보가 넘는 하루를 뺐기 때문입니다.");
}

// ================= 7. 배치 =================
{
  const s = content("데이터와 파이프라인", "매일 03:30, Airflow가 통계를 다시 계산해요", "DAG insight_daily · Spark local[2] · HDFS Parquet 날짜 파티션");
  const steps = [
    ["load_hdfs", "하루·15분 걸음을 Parquet로, dt 날짜 폴더에"],
    ["aggregate", "28일 개인 지표와 또래 분포"],
    ["trend", "12주 주간 평균 (개인 · 전체)"],
    ["recommend", "31차원 패턴과 유사도 Top 5"],
    ["compact", "매달 1일, 지난달을 월 폴더로"],
  ];
  const cx = (i) => X0 + 1.2 + i * 2.43;
  s.addShape(pres.ShapeType.line, { x: cx(0), y: 2.25, w: cx(4) - cx(0), h: 0, line: { color: THEME.colors.accent6, width: 2 }, objectName: "timeline" });
  steps.forEach(([n, d], i) => {
    num(s, i + 1, cx(i) - 0.35, 1.9, 0.7);
    text(s, n, { x: cx(i) - 1.15, y: 2.75, w: 2.3, h: 0.4, fontSize: 16, bold: true, align: "center" });
    text(s, d, { x: cx(i) - 1.15, y: 3.15, w: 2.3, h: 0.95, fontSize: 14, color: C.text2, align: "center" });
  });
  const st = [["208", "HDFS 날짜 · 월 폴더"], ["45,420", "마지막 실행 출력 행"], ["5 / 5", "12/21 대상 작업 모두 성공"]];
  st.forEach(([v, l], i) => stat(s, X0 + i * (3.878 + 0.25), 4.45, 3.878, 1.55, v, l, { size: 36 }));
  text(s, "대상 날짜 결과를 통째로 덮어써서 다시 돌려도 같고, 단계마다 입력·출력 건수를 batch_run 표에 남겨요", { x: X0, y: 6.17, w: CW, h: 0.45, fontSize: 14, color: C.text2 });
  s.addNotes("배치는 Airflow DAG 하나입니다. 서비스 원본을 HDFS에 날짜 파티션으로 쌓고, Spark가 28일 지표와 또래 분포, 12주 추이, 비슷한 산책러를 계산합니다. 매달 1일에는 지난달 날짜 폴더를 하나로 합칩니다. 12월 21일 대상 실행은 3분 47초에 다섯 작업 모두 성공했습니다.");
}

// ================= 8. 또래 =================
pres.addSection({ title: "분석 기능" });
{
  const s = content("분석 기능", "또래 69명은 주말에 21% 덜 걸어요", "또래 = 최근 28일 중 7일 이상 걸은 앱 사용자 전체 (12/21 기준)");
  card(s, X0, 1.85, 7.25, 4.8);
  s.addChart(pres.ChartType.bar, [{ name: "하루 평균 걸음", labels: ["하위 10%", "25%", "중간", "75%", "상위 10%"], values: [2801, 3737, 4914, 6700, 8752] }], {
    x: X0 + 0.2, y: 1.95, w: 6.85, h: 4.6, barDir: "col", barGapWidthPct: 60,
    chartColors: [THEME.colors.dk1], showLegend: false,
    showTitle: true, title: "또래 하루 평균 걸음 분포", titleFontSize: 16, titleColor: THEME.colors.dk1, titleFontFace: "+mn-lt",
    showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", dataLabelFontSize: 13, dataLabelColor: THEME.colors.dk1, dataLabelFontFace: "+mn-lt",
    catAxisLabelColor: THEME.colors.dk2, catAxisLabelFontSize: 13, catAxisLabelFontFace: "+mn-lt", catAxisLineShow: false,
    valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" },
    plotArea: { fill: { color: THEME.colors.lt2 } }, fill: THEME.colors.lt2,
    objectName: "peer-chart", altText: "또래 하루 평균 걸음 분포: 하위 10% 2,801, 25% 3,737, 중간 4,914, 75% 6,700, 상위 10% 8,752",
  });
  stat(s, 8.1, 1.85, 2.2, 1.5, "5,822", "평일 평균", { size: 30 });
  stat(s, 10.53, 1.85, 2.2, 1.5, "4,574", "주말 평균", { size: 30 });
  card(s, 8.1, 3.55, 4.63, 1.6);
  text(s, "−21%", { x: 8.4, y: 3.7, w: 2.2, h: 0.9, fontSize: 44, bold: true, color: C.accent1, valign: "middle" });
  text(s, "주말 걸음,\n평일 대비", { x: 10.6, y: 3.75, w: 1.95, h: 0.8, fontSize: 14, color: C.text2, valign: "middle" });
  text(s, "또래 평균 5,482걸음 · 12/21 기준", { x: 8.4, y: 4.65, w: 4.1, h: 0.35, fontSize: 12, color: C.text2 });
  card(s, 8.1, 5.35, 4.63, 1.3);
  text(s, "개인 화면에는 백분위와 차이(%)만 보여 주고, 또래가 10명 미만이면 비교 칸을 숨겨요", { x: 8.4, y: 5.5, w: 4.05, h: 1.0, fontSize: 14, valign: "middle" });
  s.addNotes("또래는 최근 28일 중 7일 이상 걸은 앱 사용자 전체로 정했습니다. 12월 21일 기준 69명이고, 중간값은 하루 4,914걸음입니다. 재미있는 점은 또래 전체가 주말에 평일보다 21% 덜 걷는다는 것입니다. 개인 화면에는 백분위만 보여 주고, 10명이 안 되면 비교를 숨깁니다.");
}

// ================= 9. 비슷한 산책러 =================
{
  const s = content("분석 기능", "걷는 패턴이 닮은 걸음 소울메이트", "Spark로 만든 31차원 패턴을 pgvector 코사인 유사도로 비교해요");
  card(s, X0, 1.85, 6.6, 4.8);
  text(s, "계정마다 31칸 패턴", { x: X0 + 0.35, y: 2.05, w: 4.0, h: 0.4, fontSize: 17, bold: true });
  exampleTag(s, X0 + 6.6 - 1.45, 2.08);
  const hours = [0, 0, 0, 0, 0, 0.15, 0.45, 0.85, 0.6, 0.3, 0.22, 0.3, 0.4, 0.3, 0.22, 0.28, 0.4, 0.62, 1.0, 0.78, 0.5, 0.28, 0.1, 0.02];
  const hb = 4.5, hx = X0 + 0.4, hmax = 1.75;
  hours.forEach((v, i) => {
    const h = Math.max(0.03, v * hmax);
    s.addShape(pres.ShapeType.rect, { x: hx + i * 0.24, y: hb - h, w: 0.17, h, fill: { color: i === 18 ? C.accent1 : C.text1 }, line: { type: "none" }, objectName: nm("hbar") });
  });
  text(s, "시간대 24칸 (0~23시)", { x: hx, y: hb + 0.08, w: 4.0, h: 0.3, fontSize: 12, color: C.text2 });
  const days = [0.8, 0.85, 0.8, 0.9, 0.75, 0.55, 0.5], dl = ["월", "화", "수", "목", "금", "토", "일"];
  const db = 6.0, dmax = 0.85;
  days.forEach((v, i) => {
    const h = v * dmax;
    s.addShape(pres.ShapeType.rect, { x: hx + i * 0.62, y: db - h, w: 0.42, h, fill: { color: i >= 5 ? C.accent4 : C.text1 }, line: { type: "none" }, objectName: nm("dbar") });
    text(s, dl[i], { x: hx + i * 0.62, y: db + 0.05, w: 0.42, h: 0.28, fontSize: 11, color: C.text2, align: "center" });
  });
  text(s, "요일 7칸", { x: hx + 4.5, y: db - 0.35, w: 1.4, h: 0.3, fontSize: 12, color: C.text2 });
  featureRows(s, [
    ["벡터 만들기", "시간대 · 요일별 걸음 비율을 31칸으로"],
    ["가장 가까운 5명", "pgvector 코사인 거리로 상위 5명"],
    ["소울메이트는 닉네임으로", "앱 랭킹 참여자만, 걸음 수는 숨겨요"],
  ], 7.5, 1.85, 5.23, 0.95, 0.17);
  stat(s, 7.5, 5.21, 2.5, 1.44, "345", "추천 쌍 (69명)", { size: 30 });
  stat(s, 10.23, 5.21, 2.5, 1.44, "0.69~0.97", "유사도 범위", { size: 26 });
  s.addNotes("비슷한 산책러는 걷는 모양으로 찾습니다. 시간대 24칸과 요일 7칸, 합쳐서 31칸 비율 벡터를 Spark가 만들고 pgvector에 저장한 뒤, 코사인 유사도로 가장 가까운 5명을 고릅니다. 그중 가장 가까운 한 명을 걸음 소울메이트로 닉네임과 함께 보여 줍니다. 닉네임은 앱 랭킹에 참여 중인 사람만 보이고, 차단한 사이는 빠지고, 그 사람의 걸음 수는 보여 주지 않습니다. 비슷한 산책러 다섯 명의 걸음은 한 사람씩 보이지 않게 평균만 나갑니다. 기록에 묻기에서 닉네임을 적어 물으면 나와 비슷한 정도를 %로만 알려 줍니다. 처리방침도 이에 맞춰 고쳤습니다.");
}

// ================= 9-2. 왜 소울메이트인가 =================
{
  const s = content("분석 기능", "왜 소울메이트인지 그래프로 보여요", "걸음 수는 빼고, 언제 걷는지의 비율만 나와 겹쳐요");
  exampleTag(s, X0 + CW - 1.15, 1.2);
  [["나", "202020", 8.75], ["소울메이트", "DB7263", 9.65]].forEach(([name, color, x]) => {
    s.addShape(pres.ShapeType.ellipse, { x, y: 1.28, w: 0.18, h: 0.18, fill: { color }, line: { type: "none" }, objectName: nm("legend") });
    text(s, name, { x: x + 0.27, y: 1.2, w: 1.4, h: 0.34, fontSize: 14, valign: "middle" });
  });
  const ih = 4.8, iw = ih * 840 / 477.5, y = 1.85; // 화면 캡처: 시간대 카드 + 요일·주말 카드
  s.addImage({ path: IMG("soulmate-match.png"), x: X0, y, w: iw, h: ih, altText: "소울메이트 그래프: 시간대 93% 비슷(좌우 대칭 막대), 요일 98% 비슷(겹친 두 선), 주말 비중 1%p 차이(점 두 개)", objectName: "soulmate-match" });
  featureRows(s, [
    ["대칭일수록 닮음", "시간대 24칸 유사도"],
    ["선이 붙을수록 닮음", "요일 7칸 유사도"],
    ["점이 가까울수록 닮음", "주말 비중, 매일 같으면 29%"],
  ], X0 + iw + 0.25, y, CW - iw - 0.25, 1.44, 0.24);
  s.addNotes("소울메이트가 왜 뽑혔는지를 숫자 하나가 아니라 그래프로 보여 줍니다. 왼쪽은 하루 중 언제 걷는지입니다. 가운데를 기준으로 왼쪽이 나, 오른쪽이 상대라서 좌우가 대칭일수록 닮은 겁니다. 오른쪽 위는 요일입니다. 두 선이 거의 붙어 있으면 요일 습관이 같은 겁니다. 그 아래는 주말에 걷는 비중입니다. 시간대와 요일 유사도를 함께 반영한 값이 앞에서 본 31칸 코사인 유사도입니다. 상대의 걸음 수는 보여 주지 않고 비율만 보여 주며, 시간대도 한 시간 단위가 아니라 다섯 구간까지만 보여 줍니다. 화면은 발표용 예시 데이터입니다.");
}

// ================= 10. AI =================
{
  const s = content("분석 기능", "숫자는 서버가 세고, AI는 말로 풀어요", "요약과 기록에 묻기 · Claude Sonnet 5.5");
  const iw = 6.3, ih = iw * 350 / 710;
  s.addImage({ path: IMG("ask.png"), x: X0, y: 1.85, w: iw, h: ih, altText: "기록에 묻기 화면: 가장 많이 걸은 날은 7월 17일 17,752걸음, 상위 다섯 날 막대와 근거 날짜", objectName: "ask" });
  exampleTag(s, X0 + 0.2, 1.97);
  card(s, X0, 5.35, iw, 1.3);
  text(s, "모델에 보내는 것", { x: X0 + 0.3, y: 5.6, w: 3.2, h: 0.35, fontSize: 15, bold: true });
  text(s, "통계 화면의 숫자, 계산한 답, 근거 날짜", { x: X0 + 0.3, y: 6.0, w: 3.1, h: 0.45, fontSize: 14, color: C.text2 });
  text(s, "보내지 않는 것", { x: X0 + 3.6, y: 5.6, w: 2.5, h: 0.35, fontSize: 15, bold: true });
  text(s, "이름, 계정 키, 다른 사람의 값", { x: X0 + 3.6, y: 6.0, w: 2.5, h: 0.45, fontSize: 14, color: C.text2 });
  featureRows(s, [
    ["말을 조건으로", "'주말 저녁', '지난달 최고 기록'을 그대로 알아들어요"],
    ["기록으로 계산", "최고 · 평균 · 요일 · 추세를 세고 근거 날짜를 붙여요"],
    ["비용 상한", "월 $5 · 하루 300회 · 계정당 5회"],
    ["멈추지 않게", "키가 없거나 한도를 넘으면 계산한 답을 그대로 보여요"],
  ], X0 + iw + 0.3, 1.85, CW - iw - 0.3, 1.05, 0.2);
  s.addNotes("AI는 두 곳에 씁니다. 홈의 요약과 기록에 묻기입니다. 질문이 들어오면 먼저 서버가 말을 조건으로 바꾸고, Elasticsearch로 맞는 날을 찾아 직접 셉니다. AI는 그렇게 계산한 숫자를 말로 풀기만 하도록 맡겼습니다. 실제 기록에서 가장 많이 걸은 날을 물어 확인했더니, 기록이 있는 122명 모두 맞는 값이 나왔습니다. 비용은 월 5달러, 하루 300회, 계정당 5회로 코드에서 막고, 키가 없거나 한도를 넘으면 계산한 답을 그대로 보여 줍니다. 요약은 30일만 보관합니다.");
}

// ================= 11. 최애 캐릭터 =================
{
  const s = content("분석 기능", "앱에서 같이 걸은 친구가 최애 캐릭터", "앱의 '같이 걸은 걸음'과 같은 계산을 웹에서 해요");
  const ih = CW * 258 / 1380;
  s.addImage({ path: IMG("buddy.png"), x: X0, y: 1.85, w: CW, h: ih, altText: "같이 걸은 친구들: 모찌 Lv.6, 하루 Lv.4, 토리 Lv.3, 당근 Lv.2, 호두 Lv.1", objectName: "buddy-parade" });
  exampleTag(s, X0 + CW - 1.3, 1.95);
  const cards = [
    ["내 기록만", "Firestore 본인 기록을 사용자 토큰으로 읽어요. 규칙상 남의 기록은 못 읽어요"],
    ["저장하지 않음", "서버는 계산만 하고 결과를 남기지 않아요"],
    ["앱과 같은 그림", "앱 서버의 걷기 그림을 앱과 같은 속도로 움직여요. 친구 10마리 모두 확인했어요"],
  ];
  cards.forEach(([h, b], i) => {
    const x = X0 + i * (3.878 + 0.25);
    card(s, x, 4.45, 3.878, 2.2);
    text(s, h, { x: x + 0.3, y: 4.7, w: 3.28, h: 0.4, fontSize: 17, bold: true });
    text(s, b, { x: x + 0.3, y: 5.2, w: 3.28, h: 1.3, fontSize: 16, color: C.text2 });
  });
  s.addNotes("앱 사용자에게 재미를 주려고 최애 캐릭터를 넣었습니다. 앱의 같이 걸은 걸음과 같은 계산을, 본인 Firestore 기록을 사용자 토큰으로 읽어서 합니다. 서버에는 저장하지 않고, 그림은 앱이 쓰는 서버 그림에서 걷는 프레임을 가져와서, 홈 화면에서 앱과 똑같이 걸어 다닙니다. 맨 앞이 가장 많이 같이 걸은 최애 캐릭터입니다.");
}

// ================= 12. 안전 =================
pres.addSection({ title: "안전과 결과" });
{
  const s = content("안전과 결과", "내 데이터만, 멈춰도 안전하게", "실제 사용자 데이터라서 처음부터 지킬 것을 코드로 정했어요");
  const items = [
    ["가명 키", "UID 대신 HMAC-SHA256 키만 저장하고 응답해요"],
    ["내 것만 조회", "토큰의 UID로 만든 키로만 /api/me를 조회해요"],
    ["소수 보호", "또래 10명 미만이면 숨기고, 남의 평균은 100 단위로"],
    ["삭제 약속", "탈퇴하면 표·AI 요약·색인·HDFS에서 모두 지워요"],
    ["대량 삭제 보류", "한 번에 활성 계정 20%가 넘게 사라지면 멈추고 기록해요"],
    ["동기화 멈춤 보호", "계정 대조가 6시간 넘게 멈추면 개인 API를 503으로 막아요"],
  ];
  items.forEach(([h, b], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    const x = X0 + col * (3.878 + 0.25), y = 1.85 + row * (2.25 + 0.25);
    card(s, x, y, 3.878, 2.25);
    num(s, i + 1, x + 0.3, y + 0.3, 0.45);
    text(s, h, { x: x + 0.95, y: y + 0.3, w: 2.65, h: 0.45, fontSize: 17, bold: true, valign: "middle" });
    text(s, b, { x: x + 0.3, y: y + 0.95, w: 3.28, h: 1.15, fontSize: 16, color: C.text2 });
  });
  s.addNotes("실제 사용자 데이터라서 지킬 것을 먼저 정했습니다. 저장과 응답은 가명 키로만 하고, 개인 API는 토큰의 본인 키로만 조회합니다. 탈퇴는 모든 저장소에서 지우고, 반대로 원천 오류로 계정이 한꺼번에 사라져 보이면 삭제를 멈춥니다. 계정 대조가 멈추면 지워졌어야 할 기록이 보일 수 있어서 개인 화면을 막습니다.");
}

// ================= 13. 결과 =================
{
  const s = content("안전과 결과", "12월 22일 기준, 7단계 모두 정상이에요", "실제 서비스의 파이프라인 화면");
  const iw = 6.4, ih = iw * 536 / 900;
  s.addImage({ path: IMG("pipeline-page.png"), x: X0, y: 1.85, w: iw, h: ih, altText: "파이프라인 화면: 일곱 단계 모두 정상", objectName: "pipeline-page" });
  const tl = [["12/11", "기획·목업"], ["12/20", "실데이터·배포"], ["12/21", "배치·추천"], ["12/22", "화면 개편"], ["12/24", "발표"]];
  tl.forEach(([d, t], i) => {
    const tw = (iw - 4 * 0.12) / 5, x = X0 + i * (tw + 0.12);
    card(s, x, 5.78, tw, 0.87);
    text(s, d, { x: x + 0.15, y: 5.88, w: tw - 0.2, h: 0.36, fontSize: 17, bold: true, color: i === 4 ? C.accent1 : C.text1 });
    text(s, t, { x: x + 0.12, y: 6.25, w: tw - 0.16, h: 0.3, fontSize: 11, color: C.text2 });
  });
  stat(s, 7.3, 1.85, 5.43, 1.45, "680", "자동 시험 통과 · 프런트 502 · API 109 · 파이프라인 69", { size: 32, labelSize: 12 });
  stat(s, 7.3, 3.52, 5.43, 1.45, "5.6GB", "상시 서비스 메모리 상한 합 · OCI 무료 자원의 일부", { size: 32, labelSize: 12 });
  stat(s, 7.3, 5.2, 5.43, 1.45, "HTTPS", "무료 주소 · Tailscale Funnel", { size: 32, labelSize: 12 });
  s.addNotes("현재 상태입니다. 파이프라인 화면에서 일곱 단계가 모두 정상이고, 자동 시험 680개가 통과합니다. 서비스 메모리 상한을 다 합쳐도 5.6기가로, 기존 OCI 무료 서버 안에서 운영 앱과 같이 돌고 있습니다. 12월 11일 목업에서 시작해 20일에 실제 데이터로 바꿨고, 21일에 배치와 추천을, 22일에 화면 개편과 질문 계산을 붙였습니다.");
}

// ================= 14. 마무리 =================
pres.addSection({ title: "마무리" });
{
  const s = pres.addSlide({ masterName: "TITLE_DARK", sectionTitle: "마무리" });
  s.addText("감사합니다", { placeholder: "title" });
  s.addText("직접 들어가 보세요", { placeholder: "body" });
  text(s, "dangdang-insight.tail81ab5d.ts.net", { x: 0.8, y: 4.15, w: 7.6, h: 0.55, fontSize: 26, bold: true, color: C.background1 });
  text(s, "댕댕워커즈 계정(Google · Apple)으로 로그인 · 계정이 없으면 예시로 둘러보기", { x: 0.8, y: 4.75, w: 7.6, h: 0.4, fontSize: 14, color: C.accent4 });
  text(s, "GitLab  lab.ssafy.com/solomon2752/final-pjt", { x: 0.8, y: 5.2, w: 7.6, h: 0.4, fontSize: 14, color: C.accent4 });
  card(s, 8.75, 1.55, 3.85, 4.35, C.accent3, 0.3);
  text(s, "시연 순서", { x: 9.1, y: 1.85, w: 3.2, h: 0.45, fontSize: 18, bold: true, color: C.background1 });
  const demo = ["로그인과 내 통계", "앱에서 걸으면 60초 뒤 파이프라인 숫자가 올라감", "기록 검색 · 기록에 묻기", "Airflow 배치와 HDFS 날짜 폴더"];
  demo.forEach((d, i) => {
    const y = 2.5 + i * 0.82;
    num(s, i + 1, 9.1, y, 0.42, C.background1, C.text1);
    text(s, d, { x: 9.7, y: y - 0.14, w: 2.7, h: 0.7, fontSize: 14, color: C.background1, valign: "middle" });
  });
  s.addNotes("마지막으로 시연입니다. 주소로 들어가 로그인하면 내 통계가 나오고, 앱에서 걸음이 올라가면 60초 안에 파이프라인 화면 숫자가 바뀌는 것을 보여 드리겠습니다. 감사합니다.");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
