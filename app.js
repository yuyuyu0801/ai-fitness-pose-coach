import {
  FilesetResolver,
  PoseLandmarker,
  DrawingUtils
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304";

const MODEL_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

// Keep scoring separate from pose detection so a future coach-reviewed standard
// can replace these experimental thresholds without rewriting the camera engine.
const SCORING_STANDARD = {
  version: "experimental-0.2",
  squat: {
    enterAngle: 138,
    bottomAngle: 112,
    finishAngle: 154,
    depthMajorHipGap: .06,
    depthMinorHipGap: .025,
    trunkMajorChange: 36,
    trunkMinorChange: 26,
    heelMajorLift: .32,
    heelMinorLift: .20
  },
  legRaise: {
    enterAngle: 22,
    targetAngle: 30,
    finishAngle: 12,
    torsoMajorShift: .30,
    torsoMinorShift: .20,
    pelvisMajorTilt: 14,
    pelvisMinorTilt: 9,
    kneeMinimum: 154
  },
  tempo: { tooFast: 1.2, fast: 1.7 }
};

const el = {
  video: document.querySelector("#cameraVideo"),
  canvas: document.querySelector("#poseCanvas"),
  frame: document.querySelector("#cameraFrame"),
  empty: document.querySelector("#cameraEmpty"),
  loading: document.querySelector("#loadingLayer"),
  guide: document.querySelector("#frameGuide"),
  framingAlert: document.querySelector("#framingAlert"),
  angleChip: document.querySelector("#angleChip"),
  start: document.querySelector("#startButton"),
  stop: document.querySelector("#stopButton"),
  modelStatus: document.querySelector("#modelStatus"),
  liveDot: document.querySelector("#liveDot"),
  liveLabel: document.querySelector("#liveLabel"),
  detectedView: document.querySelector("#detectedView"),
  viewMode: document.querySelector("#viewMode"),
  viewHint: document.querySelector("#viewHint"),
  voice: document.querySelector("#voiceToggle"),
  repCount: document.querySelector("#repCount"),
  formScore: document.querySelector("#formScore"),
  phase: document.querySelector("#phaseLabel"),
  feedbackCard: document.querySelector("#feedbackCard"),
  feedback: document.querySelector("#feedbackText"),
  exerciseCards: [...document.querySelectorAll(".exercise-card")]
};

const ctx = el.canvas.getContext("2d");
let drawingUtils;
let poseLandmarker;
let stream;
let animationId;
let running = false;
let lastVideoTime = -1;
let exercise = "squat";
let repCount = 0;
let score = 100;
let phase = "standing";
let reachedActiveRange = false;
let minPrimaryAngle = 180;
let repStartedAt = 0;
let repMetrics = null;
let completedScores = [];
let standingTrunkAngle = null;
let standingHeelRatio = null;
let lastSpokenAt = 0;
let lastPenaltyAt = 0;
let orientationHistory = [];
let stableOrientation = "unknown";
let inferenceErrorCount = 0;

const exerciseConfig = {
  squat: {
    name: "深蹲",
    recommended: "side",
    hint: "深蹲建议使用侧面检测，以观察下蹲深度和躯干角度。"
  },
  legRaise: {
    name: "站立侧抬腿",
    recommended: "front",
    hint: "站立侧抬腿建议使用正面检测，以观察抬腿幅度与身体侧倾。"
  }
};

el.exerciseCards.forEach(card => {
  card.addEventListener("click", () => {
    exercise = card.dataset.exercise;
    el.exerciseCards.forEach(item => {
      const active = item === card;
      item.classList.toggle("active", active);
      item.setAttribute("aria-checked", String(active));
    });
    const config = exerciseConfig[exercise];
    el.viewMode.value = config.recommended;
    el.viewHint.textContent = config.hint;
    resetSession();
    setFeedback(`已选择${config.name}，请使用${config.recommended === "side" ? "侧面" : "正面"}机位。`, "neutral");
  });
});

el.viewMode.addEventListener("change", () => {
  const modeName = el.viewMode.value === "auto" ? "自动识别" : el.viewMode.value === "side" ? "侧面" : "正面";
  el.viewHint.textContent = el.viewMode.value === "auto"
    ? "系统会根据肩部、髋部宽度和关键点可见度估算朝向。"
    : `当前使用${modeName}规则。`;
  resetSession();
});

el.start.addEventListener("click", startCamera);
el.stop.addEventListener("click", stopCamera);
window.addEventListener("beforeunload", stopCamera);

async function createPoseLandmarker() {
  if (poseLandmarker) return;
  el.modelStatus.textContent = "正在加载模型";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm"
  );
  poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.55,
    minPosePresenceConfidence: 0.55,
    minTrackingConfidence: 0.55
  });
  drawingUtils = new DrawingUtils(ctx);
  el.modelStatus.textContent = "模型已就绪";
}

async function startCamera() {
  if (running) return;
  el.start.disabled = true;
  el.loading.hidden = false;
  el.empty.hidden = true;
  try {
    await createPoseLandmarker();
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        width: { ideal: 1280 },
        height: { ideal: 720 },
        facingMode: "user"
      },
      audio: false
    });
    el.video.srcObject = stream;
    await el.video.play();
    if (!el.video.videoWidth || !el.video.videoHeight) {
      await new Promise(resolve => el.video.addEventListener("loadeddata", resolve, { once: true }));
    }
    running = true;
    inferenceErrorCount = 0;
    resetSession();
    el.loading.hidden = true;
    el.guide.hidden = false;
    el.angleChip.hidden = false;
    el.stop.disabled = false;
    el.start.textContent = "训练进行中";
    el.liveDot.classList.add("active");
    el.liveLabel.textContent = "实时分析中";
    setFeedback("请退后一步，让头部到脚部完整进入画面。", "neutral");
    renderLoop();
  } catch (error) {
    console.error(error);
    el.loading.hidden = true;
    el.empty.hidden = false;
    el.start.disabled = false;
    el.modelStatus.textContent = poseLandmarker ? "模型已就绪" : "模型加载失败";
    const permissionDenied = error?.name === "NotAllowedError";
    setFeedback(permissionDenied
      ? "摄像头权限被拒绝。请在浏览器地址栏中允许摄像头后重试。"
      : "无法开启摄像头或加载模型，请检查网络和设备后重试。", "danger");
  }
}

function stopCamera() {
  running = false;
  if (animationId) cancelAnimationFrame(animationId);
  animationId = null;
  stream?.getTracks().forEach(track => track.stop());
  stream = null;
  el.video.srcObject = null;
  ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
  el.empty.hidden = false;
  el.loading.hidden = true;
  el.guide.hidden = true;
  el.framingAlert.hidden = true;
  el.angleChip.hidden = true;
  el.stop.disabled = true;
  el.start.disabled = false;
  el.start.innerHTML = '<span class="camera-symbol" aria-hidden="true"></span>重新开启摄像头';
  el.liveDot.classList.remove("active");
  el.liveLabel.textContent = "训练已结束";
  el.detectedView.textContent = "—";
  el.phase.textContent = "已结束";
  setFeedback(repCount ? `本次完成 ${repCount} 次，动作评分 ${score} 分。` : "本次训练未记录到完整动作。", "neutral", false);
}

function resetSession() {
  repCount = 0;
  score = 100;
  phase = "standing";
  reachedActiveRange = false;
  minPrimaryAngle = 180;
  repStartedAt = 0;
  repMetrics = null;
  completedScores = [];
  standingTrunkAngle = null;
  standingHeelRatio = null;
  orientationHistory = [];
  stableOrientation = "unknown";
  el.repCount.textContent = "0";
  el.formScore.textContent = "—";
  el.phase.textContent = running ? "等待动作" : "等待中";
}

async function renderLoop() {
  if (!running) return;
  resizeCanvas();
  if (el.video.readyState >= 2 && el.video.currentTime !== lastVideoTime) {
    lastVideoTime = el.video.currentTime;
    try {
      const result = poseLandmarker.detectForVideo(el.video, performance.now());
      inferenceErrorCount = 0;
      drawFrame(result);
    } catch (error) {
      inferenceErrorCount += 1;
      console.error("Pose inference failed", error);
      ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
      el.modelStatus.textContent = "视频已连接 · 分析重试中";
      if (inferenceErrorCount === 1 || inferenceErrorCount % 60 === 0) {
        setFeedback("摄像头画面已连接，但姿态分析暂时出错，系统正在继续重试。", "warning", false);
      }
    }
  }
  animationId = requestAnimationFrame(renderLoop);
}

function resizeCanvas() {
  const rect = el.frame.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(rect.width * dpr);
  const height = Math.round(rect.height * dpr);
  if (el.canvas.width !== width || el.canvas.height !== height) {
    el.canvas.width = width;
    el.canvas.height = height;
  }
}

function drawFrame(result) {
  ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
  el.modelStatus.textContent = "模型已就绪";

  const landmarks = result?.landmarks?.[0];
  if (!landmarks) {
    el.guide.hidden = false;
    showFramingAlert("未识别到人体，请站到虚线区域内");
    el.detectedView.textContent = "未检测到人体";
    el.phase.textContent = "请进入画面";
    setFeedback("没有检测到完整人体，请调整距离和光线。", "warning", false);
    return;
  }

  const mirrored = landmarks.map(point => ({ ...point, x: 1 - point.x }));
  const canvasWidth = el.canvas.width;
  drawingUtils.drawConnectors(mirrored, PoseLandmarker.POSE_CONNECTIONS, {
    color: "#c8ed71", lineWidth: Math.max(2, canvasWidth / 430)
  });
  drawingUtils.drawLandmarks(mirrored, {
    color: "#ffffff", fillColor: "#1f7a52", lineWidth: 1,
    radius: Math.max(2, canvasWidth / 270)
  });

  const missingParts = getMissingBodyParts(landmarks);
  const bodyVisible = missingParts.length === 0;
  el.modelStatus.textContent = bodyVisible ? "已识别全身关键点" : "已识别人体 · 请调整机位";
  el.guide.hidden = bodyVisible;
  const detected = updateOrientation(landmarks);
  el.detectedView.textContent = detected === "front" ? "正面" : detected === "side" ? "侧面" : "判断中";

  if (!bodyVisible) {
    el.phase.textContent = "调整机位";
    showFramingAlert(`${missingParts.join("、")}未识别，请调整距离或机位`);
    setFeedback(`${missingParts.join("、")}未进入有效识别范围，调整后才会继续评分。`, "warning", false);
    return;
  }

  showFramingAlert("");

  const selectedView = el.viewMode.value === "auto" ? detected : el.viewMode.value;
  const recommended = exerciseConfig[exercise].recommended;
  if (selectedView !== "unknown" && selectedView !== recommended) {
    el.phase.textContent = "朝向不匹配";
    setFeedback(`当前动作建议${recommended === "side" ? "侧身" : "正面"}面对摄像头，请调整后继续。`, "warning", false);
    return;
  }

  if (exercise === "squat") analyzeSquat(landmarks);
  else analyzeLegRaise(landmarks);
}

function updateOrientation(lm) {
  const shoulderWidth = distance2D(lm[11], lm[12]);
  const hipWidth = distance2D(lm[23], lm[24]);
  const torsoHeight = Math.max(.05, distance2D(midpoint(lm[11], lm[12]), midpoint(lm[23], lm[24])));
  const widthRatio = ((shoulderWidth + hipWidth) / 2) / torsoHeight;
  const depthDifference = Math.abs((lm[11].z ?? 0) - (lm[12].z ?? 0));
  let current = "unknown";
  if (widthRatio > .48 && depthDifference < .22) current = "front";
  else if (widthRatio < .36 || depthDifference > .30) current = "side";
  orientationHistory.push(current);
  if (orientationHistory.length > 18) orientationHistory.shift();
  const front = orientationHistory.filter(v => v === "front").length;
  const side = orientationHistory.filter(v => v === "side").length;
  if (front >= 12) stableOrientation = "front";
  else if (side >= 12) stableOrientation = "side";
  return stableOrientation;
}

function analyzeSquat(lm) {
  const standard = SCORING_STANDARD.squat;
  const side = chooseVisibleSide(lm);
  const leftSide = side === "left";
  const hip = lm[leftSide ? 23 : 24];
  const knee = lm[leftSide ? 25 : 26];
  const ankle = lm[leftSide ? 27 : 28];
  const heel = lm[leftSide ? 29 : 30];
  const foot = lm[leftSide ? 31 : 32];
  const shoulder = lm[leftSide ? 11 : 12];
  const kneeAngle = angle(hip, knee, ankle);
  const trunkFromVertical = Math.abs(Math.atan2(shoulder.x - hip.x, hip.y - shoulder.y) * 180 / Math.PI);
  const hipVsKnee = knee.y - hip.y;
  const footLength = Math.max(.02, distance2D(heel, foot));
  const heelRatio = (foot.y - heel.y) / footLength;
  el.angleChip.innerHTML = `膝角 <b>${Math.round(kneeAngle)}°</b>`;

  if (!reachedActiveRange && kneeAngle > standard.finishAngle) {
    standingTrunkAngle = smoothValue(standingTrunkAngle, trunkFromVertical, .08);
    standingHeelRatio = smoothValue(standingHeelRatio, heelRatio, .08);
  }

  if (kneeAngle < standard.enterAngle) {
    if (!reachedActiveRange) {
      repStartedAt = performance.now();
      repMetrics = { minKneeAngle: 180, minHipVsKnee: 1, maxTrunkChange: 0, maxHeelLift: 0 };
    }
    reachedActiveRange = true;
    minPrimaryAngle = Math.min(minPrimaryAngle, kneeAngle);
    const trunkChange = standingTrunkAngle == null ? 0 : Math.abs(trunkFromVertical - standingTrunkAngle);
    const heelLift = standingHeelRatio == null ? 0 : Math.max(0, heelRatio - standingHeelRatio);
    repMetrics.minKneeAngle = Math.min(repMetrics.minKneeAngle, kneeAngle);
    repMetrics.minHipVsKnee = Math.min(repMetrics.minHipVsKnee, hipVsKnee);
    repMetrics.maxTrunkChange = Math.max(repMetrics.maxTrunkChange, trunkChange);
    repMetrics.maxHeelLift = Math.max(repMetrics.maxHeelLift, heelLift);
    phase = kneeAngle < standard.bottomAngle ? "bottom" : "descending";
  } else if (reachedActiveRange && kneeAngle > standard.finishAngle) {
    const duration = (performance.now() - repStartedAt) / 1000;
    const result = scoreSquatRep(repMetrics, duration);
    finishRep(result.score, result.message);
    reachedActiveRange = false;
    minPrimaryAngle = 180;
    repMetrics = null;
    phase = "standing";
    el.phase.textContent = phaseName(phase);
    return;
  } else if (kneeAngle > 150) {
    phase = "standing";
  } else {
    phase = "rising";
  }

  el.phase.textContent = phaseName(phase);

  if (phase === "bottom" && hipVsKnee > .06) {
    setFeedback("髋部仍明显高于膝部；如果活动度允许，可平稳增加下蹲深度。", "warning");
  } else if (repMetrics?.maxHeelLift > .28) {
    setFeedback("检测到脚跟可能抬起，请减小深度并保持脚掌稳定接触地面。", "warning");
  } else if (repMetrics?.maxTrunkChange > 36) {
    setFeedback("躯干相对起始站姿前倾变化较大，请保持动作稳定。", "warning");
  } else if (Date.now() - lastPenaltyAt > 1600) {
    setFeedback(phase === "standing" ? "站姿稳定，可以开始下蹲。" : "保持脚掌稳定，平稳完成动作。", "neutral", false);
  }
}

function analyzeLegRaise(lm) {
  const standard = SCORING_STANDARD.legRaise;
  const leftAnkle = lm[27];
  const rightAnkle = lm[28];
  const leftDistance = Math.abs(leftAnkle.x - lm[23].x);
  const rightDistance = Math.abs(rightAnkle.x - lm[24].x);
  const raisedLeft = leftDistance >= rightDistance;
  const raisedHip = lm[raisedLeft ? 23 : 24];
  const raisedKnee = lm[raisedLeft ? 25 : 26];
  const raisedAnkle = lm[raisedLeft ? 27 : 28];
  const supportHip = lm[raisedLeft ? 24 : 23];
  const supportKnee = lm[raisedLeft ? 26 : 25];
  const supportAnkle = lm[raisedLeft ? 28 : 27];
  const shoulderMid = midpoint(lm[11], lm[12]);
  const hipMid = midpoint(lm[23], lm[24]);
  const shoulderWidth = Math.max(.05, distance2D(lm[11], lm[12]));
  const legFromVertical = Math.abs(Math.atan2(raisedKnee.x - raisedHip.x, raisedKnee.y - raisedHip.y) * 180 / Math.PI);
  const supportKneeAngle = angle(supportHip, supportKnee, supportAnkle);
  const raisedKneeAngle = angle(raisedHip, raisedKnee, raisedAnkle);
  const torsoShift = Math.abs(shoulderMid.x - hipMid.x) / shoulderWidth;
  const pelvisTilt = Math.abs(Math.atan2(lm[24].y - lm[23].y, lm[24].x - lm[23].x) * 180 / Math.PI);
  el.angleChip.innerHTML = `抬腿角 <b>${Math.round(legFromVertical)}°</b>`;

  if (legFromVertical > standard.enterAngle) {
    if (!reachedActiveRange) {
      repStartedAt = performance.now();
      repMetrics = { maxAngle: 0, maxTorsoShift: 0, maxPelvisTilt: 0, minSupportKnee: 180, minRaisedKnee: 180 };
    }
    reachedActiveRange = true;
    repMetrics.maxAngle = Math.max(repMetrics.maxAngle, legFromVertical);
    repMetrics.maxTorsoShift = Math.max(repMetrics.maxTorsoShift, torsoShift);
    repMetrics.maxPelvisTilt = Math.max(repMetrics.maxPelvisTilt, pelvisTilt);
    repMetrics.minSupportKnee = Math.min(repMetrics.minSupportKnee, supportKneeAngle);
    repMetrics.minRaisedKnee = Math.min(repMetrics.minRaisedKnee, raisedKneeAngle);
    phase = legFromVertical > 42 ? "bottom" : "descending";
  } else if (reachedActiveRange && legFromVertical < standard.finishAngle) {
    const duration = (performance.now() - repStartedAt) / 1000;
    const result = scoreLegRaiseRep(repMetrics, duration);
    finishRep(result.score, result.message);
    reachedActiveRange = false;
    repMetrics = null;
    phase = "standing";
    el.phase.textContent = "准备姿势";
    return;
  } else {
    phase = legFromVertical < 15 ? "standing" : "rising";
  }
  el.phase.textContent = phase === "bottom" ? "抬腿最高点" : phase === "descending" ? "正在抬腿" : phase === "rising" ? "正在回落" : "准备姿势";

  if (torsoShift > .28 && legFromVertical > 25) {
    setFeedback("身体向支撑腿一侧倾斜较多，请缩小幅度并保持躯干直立。", "warning");
  } else if (supportKneeAngle < 154) {
    setFeedback("支撑腿弯曲较明显，请在舒适范围内保持稳定。", "warning");
  } else if (raisedKneeAngle < 154 && legFromVertical > 25) {
    setFeedback("抬起腿的膝盖弯曲较明显，请减小幅度并尝试保持腿部伸展。", "warning");
  } else if (Date.now() - lastPenaltyAt > 1600) {
    setFeedback(phase === "standing" ? "保持身体直立，向侧面平稳抬腿。" : "动作稳定，避免借助身体摆动。", "neutral", false);
  }
}

function getMissingBodyParts(lm) {
  const missing = [];
  if (!isLandmarkReady(lm[0])) missing.push("头部");

  if (exercise === "squat") {
    const sideChains = [
      [11, 23, 25, 27, 29, 31],
      [12, 24, 26, 28, 30, 32]
    ];
    if (sideChains.some(chain => chain.every(index => isLandmarkReady(lm[index])))) return missing;
    const groups = [
      { name: "肩部", ids: [11, 12] },
      { name: "髋部", ids: [23, 24] },
      { name: "膝盖", ids: [25, 26] },
      { name: "脚踝", ids: [27, 28] },
      { name: "脚部", ids: [29, 30, 31, 32] }
    ];
    groups.forEach(group => {
      if (!group.ids.some(index => isLandmarkReady(lm[index]))) missing.push(group.name);
    });
    if (missing.length === 0) missing.push("同一侧完整腿部");
    return missing;
  }

  const frontPairs = [
    { one: "一侧肩部", both: "双肩", ids: [11, 12] },
    { one: "一侧髋部", both: "髋部", ids: [23, 24] },
    { one: "一侧膝盖", both: "双膝", ids: [25, 26] },
    { one: "一侧脚踝", both: "双脚踝", ids: [27, 28] }
  ];
  frontPairs.forEach(group => {
    const visible = group.ids.filter(index => isLandmarkReady(lm[index])).length;
    if (visible < 2) missing.push(visible === 0 ? group.both : group.one);
  });
  return missing;
}

function isLandmarkReady(point) {
  return point && (point.visibility ?? 1) > .38
    && point.x > .012 && point.x < .988 && point.y > .012 && point.y < .988;
}

function showFramingAlert(message) {
  el.framingAlert.textContent = message;
  el.framingAlert.hidden = !message;
}

function chooseVisibleSide(lm) {
  const left = [11, 23, 25, 27, 29, 31].reduce((sum, i) => sum + (lm[i].visibility ?? 0), 0);
  const right = [12, 24, 26, 28, 30, 32].reduce((sum, i) => sum + (lm[i].visibility ?? 0), 0);
  return left >= right ? "left" : "right";
}

function angle(a, b, c) {
  const ab = { x: a.x - b.x, y: a.y - b.y };
  const cb = { x: c.x - b.x, y: c.y - b.y };
  const dot = ab.x * cb.x + ab.y * cb.y;
  const mag = Math.hypot(ab.x, ab.y) * Math.hypot(cb.x, cb.y);
  if (!mag) return 0;
  return Math.acos(Math.max(-1, Math.min(1, dot / mag))) * 180 / Math.PI;
}

function distance2D(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
function midpoint(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
function phaseName(value) {
  return ({ standing: "准备姿势", descending: "正在下蹲", bottom: "动作最低点", rising: "正在起身" })[value] || "分析中";
}

function scoreSquatRep(metrics, duration) {
  const standard = SCORING_STANDARD.squat;
  let value = 100;
  const issues = [];
  if (metrics.minHipVsKnee > standard.depthMajorHipGap && metrics.minKneeAngle > 118) {
    value -= 25;
    issues.push("下蹲深度偏浅");
  } else if (metrics.minHipVsKnee > standard.depthMinorHipGap && metrics.minKneeAngle > 108) {
    value -= 12;
    issues.push("深度可以再增加一点");
  }
  if (metrics.maxTrunkChange > standard.trunkMajorChange) {
    value -= 15;
    issues.push("躯干前倾变化较大");
  } else if (metrics.maxTrunkChange > standard.trunkMinorChange) {
    value -= 7;
    issues.push("注意躯干稳定");
  }
  if (metrics.maxHeelLift > standard.heelMajorLift) {
    value -= 15;
    issues.push("脚跟可能抬起");
  } else if (metrics.maxHeelLift > standard.heelMinorLift) {
    value -= 7;
    issues.push("注意脚掌稳定");
  }
  if (duration < SCORING_STANDARD.tempo.tooFast) {
    value -= 10;
    issues.push("动作过快");
  } else if (duration < SCORING_STANDARD.tempo.fast) {
    value -= 5;
    issues.push("可以再慢一些");
  }
  return {
    score: Math.max(0, value),
    message: issues.length ? `完成一次：${issues.slice(0, 2).join("；")}。` : "完成一次，深度、稳定性和节奏表现良好。"
  };
}

function scoreLegRaiseRep(metrics, duration) {
  const standard = SCORING_STANDARD.legRaise;
  let value = 100;
  const issues = [];
  if (metrics.maxAngle < standard.targetAngle) {
    value -= 15;
    issues.push("抬腿幅度较小");
  }
  if (metrics.maxTorsoShift > standard.torsoMajorShift) {
    value -= 20;
    issues.push("躯干侧倾较多");
  } else if (metrics.maxTorsoShift > standard.torsoMinorShift) {
    value -= 8;
    issues.push("注意躯干直立");
  }
  if (metrics.maxPelvisTilt > standard.pelvisMajorTilt) {
    value -= 15;
    issues.push("骨盆倾斜明显");
  } else if (metrics.maxPelvisTilt > standard.pelvisMinorTilt) {
    value -= 7;
    issues.push("注意骨盆稳定");
  }
  if (metrics.minSupportKnee < standard.kneeMinimum) {
    value -= 15;
    issues.push("支撑腿弯曲");
  }
  if (metrics.minRaisedKnee < standard.kneeMinimum) {
    value -= 15;
    issues.push("抬起腿弯曲");
  }
  if (duration < SCORING_STANDARD.tempo.tooFast) {
    value -= 10;
    issues.push("动作过快");
  } else if (duration < SCORING_STANDARD.tempo.fast) {
    value -= 5;
    issues.push("回落可以更慢");
  }
  return {
    score: Math.max(0, value),
    message: issues.length ? `完成一次：${issues.slice(0, 2).join("；")}。` : "完成一次，躯干、骨盆和支撑腿保持稳定。"
  };
}

function finishRep(repScore, message) {
  repCount += 1;
  completedScores.push(repScore);
  score = Math.round(completedScores.reduce((sum, value) => sum + value, 0) / completedScores.length);
  el.repCount.textContent = String(repCount);
  el.formScore.textContent = String(score);
  setFeedback(`${message} 本次 ${repScore} 分。`, repScore >= 85 ? "neutral" : "warning");
}

function smoothValue(current, next, rate) {
  return current == null ? next : current * (1 - rate) + next * rate;
}

function setFeedback(message, tone = "neutral", speak = true) {
  if (el.feedback.textContent === message) return;
  el.feedback.textContent = message;
  el.feedbackCard.dataset.tone = tone;
  el.feedbackCard.querySelector(".feedback-icon").textContent = tone === "danger" ? "!" : tone === "warning" ? "•" : "✓";
  if (tone === "warning" || tone === "danger") lastPenaltyAt = Date.now();
  if (speak && el.voice.checked && running && tone !== "neutral") speakMessage(message);
}

function speakMessage(message) {
  const now = Date.now();
  if (!window.speechSynthesis || now - lastSpokenAt < 3500) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = "zh-CN";
  utterance.rate = 1.05;
  window.speechSynthesis.speak(utterance);
  lastSpokenAt = now;
}



