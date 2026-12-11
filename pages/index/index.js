var levelsModule = require('../../utils/levels.js');
var physics = require('../../utils/physics.js');
var renderer = require('../../utils/renderer.js');

var STORAGE_KEY = 'tiltBallProgressV1';
var SETTINGS_KEY = 'tiltBallSettingsV1';
// 灵敏度：默认值与玩家可调范围
var SENSITIVITY_DEFAULT = 1.1;
var SENSITIVITY_MIN = 0.5;
var SENSITIVITY_MAX = 2.0;
var SENSITIVITY_STEP = 0.1;
var DEAD_ZONE = 0.03;
var CHECKPOINT_RADIUS = 0.42;
// 低通滤波系数（0~1）：越小越平滑但响应越慢，越大越灵敏但越容易抖
var SMOOTHING = 0.25;

function normalizeSensitivity(value) {
  var n = Number(value);
  if (!isFinite(n)) {
    return SENSITIVITY_DEFAULT;
  }
  n = Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n));
  // 对齐到步长，避免浮点误差（如 1.2000000000000002）
  return Number((Math.round(n / SENSITIVITY_STEP) * SENSITIVITY_STEP).toFixed(2));
}

function formatSensitivity(value) {
  return value.toFixed(1) + 'x';
}

function formatTime(seconds) {
  if (!isFinite(seconds) || seconds < 0) {
    seconds = 0;
  }
  return seconds.toFixed(1) + 's';
}

function toast(title) {
  try {
    wx.showToast({ title: title, icon: 'none', duration: 1200 });
  } catch (_) {}
}

function keepScreenOn(on) {
  try {
    if (wx.setKeepScreenOn) {
      wx.setKeepScreenOn({ keepScreenOn: !!on });
    }
  } catch (_) {}
}

function vibrate() {
  try {
    wx.vibrateShort({ type: 'light' });
  } catch (_) {}
}

Page({
  data: {
    levelName: '',
    hint: '',
    timeText: '0.0s',
    sensorText: '检测中',
    sensorUnavailable: false,
    tiltText: '+0.00,-0.00',
    checkpointText: '0/0',
    checkpointNotice: '',
    levelTabs: [],
    status: 'ready',
    overlayKicker: 'READY',
    overlayTitle: '倾斜手机开始',
    overlayDesc: '以当前姿态为水平，轻倾手机控制小球。',
    primaryText: '开始游戏',
    primaryDisabled: false,
    invertLabel: '反转上下',
    sensitivity: SENSITIVITY_DEFAULT,
    sensitivityText: formatSensitivity(SENSITIVITY_DEFAULT),
    sensitivityMin: SENSITIVITY_MIN,
    sensitivityMax: SENSITIVITY_MAX,
    sensitivityStep: SENSITIVITY_STEP
  },

  onLoad: function () {
    this._levels = levelsModule.prepareLevels();
    this._progress = this._loadProgress();
    this._sensitivity = this._loadSensitivity();
    this.setData({
      sensitivity: this._sensitivity,
      sensitivityText: formatSensitivity(this._sensitivity)
    });
    this._onAccel = this.handleAccelerometer.bind(this);

    this._rawTilt = { x: 0, y: 0 };
    this._bias = { x: 0, y: 0 };
    this._tilt = { x: 0, y: 0 };
    this._invert = -1;
    this._hasSensorData = false;
    this._sensorUnavailable = false;
    this._sensorCheckTimer = null;
    this._scaleDetected = false;
    this._accelScale = 9.8;
    this._pendingCalibrate = false;
    this._sensorStarted = false;
    this._canvasReady = false;
    this._rafHandle = null;
    this._rafIsTimer = false;
    this._status = 'ready';
    this._elapsed = 0;
    this._checkpointIndex = 0;
    this._lastHudAt = 0;
    this._lastInvertAt = 0;
    this._lastFrameAt = 0;
    this._lastFinishToast = 0;
    this._noticeTimer = null;

    this.initLevel(0);
  },

  onReady: function () {
    this._initCanvas();
  },

  onShow: function () {
    if (this._canvasReady) {
      this._startSensors();
      this._startLoop();
    }
    if (this._status === 'running') {
      keepScreenOn(true);
    }
  },

  onHide: function () {
    keepScreenOn(false);
    this._stopSensors();
    this._clearSensorCheck();
    this._clearNotice();
    this._stopLoop();
  },

  onUnload: function () {
    keepScreenOn(false);
    this._stopSensors();
    this._clearSensorCheck();
    this._clearNotice();
    this._stopLoop();
  },

  _loadProgress: function () {
    try {
      const saved = wx.getStorageSync(STORAGE_KEY);
      if (saved && typeof saved === 'object') {
        return {
          unlocked: Math.min(Math.max(Number(saved.unlocked) || 0, 0), this._levels ? this._levels.length - 1 : 0),
          best: saved.best && typeof saved.best === 'object' ? saved.best : {}
        };
      }
    } catch (_) {}
    return { unlocked: 0, best: {} };
  },

  _saveProgress: function () {
    try {
      wx.setStorageSync(STORAGE_KEY, this._progress);
    } catch (_) {}
  },

  _loadSensitivity: function () {
    try {
      const saved = wx.getStorageSync(SETTINGS_KEY);
      if (saved && typeof saved === 'object' && saved.sensitivity !== undefined) {
        return normalizeSensitivity(saved.sensitivity);
      }
    } catch (_) {}
    return SENSITIVITY_DEFAULT;
  },

  _saveSensitivity: function () {
    try {
      wx.setStorageSync(SETTINGS_KEY, { sensitivity: this._sensitivity });
    } catch (_) {}
  },

  _applySensitivity: function (value) {
    this._sensitivity = normalizeSensitivity(value);
    this.setData({
      sensitivity: this._sensitivity,
      sensitivityText: formatSensitivity(this._sensitivity)
    });
  },

  // 拖动过程中实时生效，方便边玩边调
  onSensitivityChanging: function (event) {
    this._applySensitivity(event.detail.value);
  },

  // 松手后保存到本地
  onSensitivityChange: function (event) {
    this._applySensitivity(event.detail.value);
    this._saveSensitivity();
  },

  resetSensitivity: function () {
    this._applySensitivity(SENSITIVITY_DEFAULT);
    this._saveSensitivity();
    toast('灵敏度已恢复默认');
  },

  _initCanvas: function () {
    const query = this.createSelectorQuery();
    query
      .select('#gameCanvas')
      .fields({ node: true, size: true, rect: true })
      .exec((res) => {
        const item = res && res[0];
        if (!item || !item.node) {
          toast('画布初始化失败');
          return;
        }

        let dpr = 1;
        try {
          const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          dpr = info.pixelRatio || 1;
        } catch (_) {}

        const canvas = item.node;
        canvas.width = Math.floor(item.width * dpr);
        canvas.height = Math.floor(item.height * dpr);
        const ctx = canvas.getContext('2d');
        ctx.scale(dpr, dpr);

        this._canvas = canvas;
        this._ctx = ctx;
        this._layout = { width: item.width, height: item.height };
        this._canvasRect = { left: item.left || 0, top: item.top || 0 };
        this._canvasReady = true;

        this._computeBoardLayout();
        this._startSensors();
        this._startLoop();
        this._render();
      });
  },

  _computeBoardLayout: function () {
    if (!this._canvasReady || !this._levels) {
      return;
    }
    const level = this._levels[this._levelIndex];
    const pad = 18;
    const cell = Math.max(
      4,
      Math.min(
        (this._layout.width - pad * 2) / level.cols,
        (this._layout.height - pad * 2) / level.rows
      )
    );
    this._board = {
      cell: cell,
      originX: (this._layout.width - cell * level.cols) / 2,
      originY: (this._layout.height - cell * level.rows) / 2
    };
  },

  _refreshLevelTabs: function () {
    const tabs = this._levels.map((level, index) => {
      return {
        key: 'level-' + index,
        index: index,
        active: index === this._levelIndex,
        unlocked: index <= this._progress.unlocked
      };
    });
    this.setData({ levelTabs: tabs });
  },

  initLevel: function (index) {
    const level = this._levels[index];
    if (!level) {
      return;
    }

    this._levelIndex = index;
    this._ball = {
      x: level.start.x + 0.5,
      y: level.start.y + 0.5,
      vx: 0,
      vy: 0
    };
    this._elapsed = 0;
    this._checkpointIndex = 0;
    this._tilt = { x: 0, y: 0 };
    this._lastFinishToast = 0;
    this._clearNotice();
    this._computeBoardLayout();
    this._refreshLevelTabs();

    this.setData({
      levelName: level.name,
      hint: level.hint,
      timeText: formatTime(0),
      tiltText: '+0.00,-0.00',
      checkpointText: '0/' + level.checkpoints.length
    });

    this._setStatus('ready');
    this._render();
  },

  _setStatus: function (status) {
    this._status = status;
    let overlay = {
      kicker: '',
      title: '',
      desc: '',
      primaryText: '',
      action: ''
    };

    if (status === 'ready') {
      overlay = this._sensorUnavailable
        ? {
            kicker: 'NO SENSOR',
            title: '无法游玩',
            desc: '此设备没有重力感应器，本游戏需要通过倾斜手机控制小球。请在支持加速度计的手机微信中打开。',
            primaryText: '无法开始',
            action: 'none'
          }
        : {
            kicker: 'READY',
            title: this._levelIndex === 0 ? '倾斜手机开始' : '准备好了吗',
            desc: '以当前握持姿态为水平，轻倾手机控制小球。',
            primaryText: '开始游戏',
            action: 'start'
          };
    } else if (status === 'won') {
      const hasNext = this._levelIndex < this._levels.length - 1;
      const best = this._progress.best[String(this._levelIndex)];
      overlay = {
        kicker: 'CLEAR',
        title: hasNext ? '过关！' : '全部通关',
        desc: '用时 ' + formatTime(this._elapsed) + (best ? '，最佳 ' + formatTime(best) : ''),
        primaryText: hasNext ? '下一关' : '再玩一次',
        action: hasNext ? 'next' : 'restart'
      };
    }

    // 游戏进行中玩家不会触碰屏幕，需保持常亮；其他状态恢复系统默认
    keepScreenOn(status === 'running');

    this._primaryAction = overlay.action;
    this.setData({
      status: status,
      sensorText: this._sensorUnavailable ? '不可用（无法游玩）' : this._hasSensorData ? '已连接' : '检测中',
      sensorUnavailable: this._sensorUnavailable,
      overlayKicker: overlay.kicker,
      overlayTitle: overlay.title,
      overlayDesc: overlay.desc,
      primaryText: overlay.primaryText,
      primaryDisabled: overlay.action === 'none'
    });
  },

  startGame: function () {
    if (this._sensorUnavailable) {
      toast('无重力感应器，无法游玩');
      return;
    }
    if (!this._sensorStarted) {
      this._startSensors();
    }
    if (this._sensorUnavailable) {
      return;
    }
    if (this._hasSensorData) {
      this._bias = { x: this._rawTilt.x, y: this._rawTilt.y };
      this._pendingCalibrate = false;
    } else {
      this._pendingCalibrate = true;
    }
    this._elapsed = 0;
    this._lastHudAt = 0;
    this._setStatus('running');
  },

  handlePrimaryAction: function () {
    if (this._primaryAction === 'next') {
      this.initLevel(this._levelIndex + 1);
    } else if (this._primaryAction === 'restart') {
      this.initLevel(this._levelIndex);
    } else {
      this.startGame();
    }
  },

  selectLevel: function (event) {
    const index = Number(event.currentTarget.dataset.index);
    if (!isFinite(index) || index < 0 || index >= this._levels.length) {
      return;
    }
    if (index > this._progress.unlocked) {
      toast('该关卡尚未解锁');
      return;
    }
    this.initLevel(index);
  },

  _startSensors: function () {
    if (!wx.startAccelerometer || !wx.onAccelerometerChange) {
      this._markSensorUnavailable();
      return;
    }
    if (this._sensorStarted) {
      return;
    }
    const self = this;
    try {
      wx.startAccelerometer({
        interval: 'game',
        fail: function () {
          self._hasSensorData = false;
          self._markSensorUnavailable();
        }
      });
      wx.onAccelerometerChange(this._onAccel);
      this._sensorStarted = true;
      this._clearSensorCheck();
      this._sensorCheckTimer = setTimeout(function () {
        self._sensorCheckTimer = null;
        if (!self._hasSensorData) {
          self._markSensorUnavailable();
        }
      }, 1500);
    } catch (_) {
      try {
        wx.stopAccelerometer();
      } catch (__) {}
      this._markSensorUnavailable();
    }
  },

  _clearSensorCheck: function () {
    if (this._sensorCheckTimer !== null) {
      clearTimeout(this._sensorCheckTimer);
      this._sensorCheckTimer = null;
    }
  },

  _markSensorUnavailable: function () {
    this._clearSensorCheck();
    this._hasSensorData = false;
    if (this._sensorUnavailable) {
      return;
    }
    this._sensorUnavailable = true;
    if (this._status === 'running') {
      this.initLevel(this._levelIndex);
      return;
    }
    this._setStatus(this._status);
  },

  _markSensorAvailable: function () {
    this._clearSensorCheck();
    if (!this._sensorUnavailable) {
      return;
    }
    this._sensorUnavailable = false;
    this._setStatus(this._status);
  },

  _stopSensors: function () {
    if (!this._sensorStarted) {
      return;
    }
    try {
      if (wx.offAccelerometerChange) {
        wx.offAccelerometerChange(this._onAccel);
      }
    } catch (_) {}
    try {
      wx.stopAccelerometer();
    } catch (_) {}
    this._sensorStarted = false;
  },

  handleAccelerometer: function (res) {
    const rx = Number(res.x) || 0;
    const ry = Number(res.y) || 0;
    const rz = Number(res.z) || 0;
    // 指数平滑（低通滤波），过滤加速度计高频抖动；首个样本直接作为初值
    if (!this._hasSensorData) {
      this._rawTilt.x = rx;
      this._rawTilt.y = ry;
    } else {
      this._rawTilt.x += (rx - this._rawTilt.x) * SMOOTHING;
      this._rawTilt.y += (ry - this._rawTilt.y) * SMOOTHING;
    }
    this._hasSensorData = true;
    this._markSensorAvailable();
    const sx = this._rawTilt.x;
    const sy = this._rawTilt.y;

    if (!this._scaleDetected) {
      const magnitude = Math.sqrt(rx * rx + ry * ry + rz * rz);
      if (magnitude > 0.5) {
        this._accelScale = magnitude > 3 ? 9.8 : 1;
        this._scaleDetected = true;
      }
    }

    if (this._pendingCalibrate) {
      this._bias = { x: sx, y: sy };
      this._tilt = { x: 0, y: 0 };
      this._pendingCalibrate = false;
    }

    let x = ((sx - this._bias.x) / this._accelScale) * this._sensitivity;
    let y = ((sy - this._bias.y) / this._accelScale) * this._sensitivity;
    x = physics.applyDeadzone(x, DEAD_ZONE);
    y = physics.applyDeadzone(y, DEAD_ZONE);
    this._tilt.x = physics.clamp(x, -1, 1);
    this._tilt.y = physics.clamp(y, -1, 1);
  },

  calibrate: function () {
    if (this._sensorUnavailable) {
      toast('无重力感应器，无法游玩');
      return;
    }
    if (!this._hasSensorData) {
      toast('传感器检测中，请稍候');
      return;
    }
    this._bias = { x: this._rawTilt.x, y: this._rawTilt.y };
    this._tilt = { x: 0, y: 0 };
    toast('已校准当前姿态');
  },

  toggleInvert: function () {
    const now = Date.now();
    if (now - this._lastInvertAt < 500) {
      return;
    }
    this._lastInvertAt = now;
    this._invert = this._invert === 1 ? -1 : 1;
    this.setData({
      invertLabel: this._invert === -1 ? '反转上下' : '上下已反转'
    });
    toast(this._invert === -1 ? '上下正常' : '上下已反转');
  },

  restart: function () {
    this.initLevel(this._levelIndex);
  },

  _getInput: function () {
    return {
      x: physics.clamp(this._tilt.x, -1, 1),
      y: physics.clamp(this._tilt.y * this._invert, -1, 1)
    };
  },

  _showNotice: function (text) {
    if (this._noticeTimer !== null) {
      clearTimeout(this._noticeTimer);
      this._noticeTimer = null;
    }
    const self = this;
    this.setData({ checkpointNotice: text });
    this._noticeTimer = setTimeout(function () {
      self._noticeTimer = null;
      self.setData({ checkpointNotice: '' });
    }, 1100);
  },

  _clearNotice: function () {
    if (this._noticeTimer !== null) {
      clearTimeout(this._noticeTimer);
      this._noticeTimer = null;
    }
    this.setData({ checkpointNotice: '' });
  },

  _checkProgress: function () {
    const level = this._levels[this._levelIndex];
    const checkpoint = level.checkpoints[this._checkpointIndex];

    if (checkpoint && physics.distanceToCell(this._ball, checkpoint) < CHECKPOINT_RADIUS) {
      this._checkpointIndex += 1;
      vibrate();
      this.setData({
        checkpointText: this._checkpointIndex + '/' + level.checkpoints.length
      });
      if (this._checkpointIndex < level.checkpoints.length) {
        this._showNotice('检查点 ' + this._checkpointIndex + '/' + level.checkpoints.length);
      }
    }

    if (physics.distanceToCell(this._ball, level.finish) < CHECKPOINT_RADIUS) {
      if (this._checkpointIndex >= level.checkpoints.length) {
        this._win();
      } else {
        const now = Date.now();
        if (now - this._lastFinishToast > 1200) {
          this._lastFinishToast = now;
          this._showNotice('先经过检查点');
        }
      }
    }
  },

  _win: function () {
    if (this._status === 'won') {
      return;
    }

    const key = String(this._levelIndex);
    const previous = this._progress.best[key];
    if (!previous || this._elapsed < previous) {
      this._progress.best[key] = this._elapsed;
    }
    this._progress.unlocked = Math.max(
      this._progress.unlocked,
      Math.min(this._levelIndex + 1, this._levels.length - 1)
    );
    this._saveProgress();
    this._refreshLevelTabs();
    this._setStatus('won');
    vibrate();
  },

  _startLoop: function () {
    if (this._rafHandle !== null) {
      return;
    }
    const self = this;
    this._lastFrameAt = Date.now();

    if (this._canvas && this._canvas.requestAnimationFrame) {
      this._rafIsTimer = false;
      const loop = function () {
        self._frame();
        self._rafHandle = self._canvas.requestAnimationFrame(loop);
      };
      this._rafHandle = this._canvas.requestAnimationFrame(loop);
    } else {
      this._rafIsTimer = true;
      const loop = function () {
        self._frame();
        self._rafHandle = setTimeout(loop, 16);
      };
      this._rafHandle = setTimeout(loop, 16);
    }
  },

  _stopLoop: function () {
    if (this._rafHandle === null) {
      return;
    }
    if (this._rafIsTimer) {
      clearTimeout(this._rafHandle);
    } else if (this._canvas && this._canvas.cancelAnimationFrame) {
      this._canvas.cancelAnimationFrame(this._rafHandle);
    }
    this._rafHandle = null;
  },

  _frame: function () {
    const now = Date.now();
    let dt = (now - this._lastFrameAt) / 1000;
    this._lastFrameAt = now;
    if (!isFinite(dt) || dt <= 0) {
      dt = 1 / 60;
    }
    dt = Math.min(dt, 0.033);

    if (this._status === 'running') {
      const level = this._levels[this._levelIndex];
      this._elapsed += dt;
      this._ball = physics.stepBall(level, this._ball, this._getInput(), dt);
      this._checkProgress();
    }

    this._render();

    if (now - this._lastHudAt >= 100) {
      this._lastHudAt = now;
      const input = this._getInput();
      const signed = function (value) {
        return (value >= 0 ? '+' : '') + value.toFixed(2);
      };
      this.setData({
        timeText: formatTime(this._elapsed),
        sensorText: this._sensorUnavailable ? '不可用（无法游玩）' : this._hasSensorData ? '已连接' : '检测中',
        tiltText: signed(input.x) + ',' + signed(input.y)
      });
    }
  },

  _render: function () {
    if (!this._canvasReady || !this._board) {
      return;
    }
    const level = this._levels[this._levelIndex];
    renderer.draw(this._ctx, {
      width: this._layout.width,
      height: this._layout.height,
      level: level,
      ball: this._ball,
      checkpointIndex: this._checkpointIndex,
      tilt: this._getInput(),
      rawTilt: this._rawTilt,
      hasSensorData: this._hasSensorData,
      // _invert 默认为 -1（屏幕坐标系下的正常方向），只有切换为 1 时才是“已反转”
      inverted: this._invert === 1,
      cell: this._board.cell,
      originX: this._board.originX,
      originY: this._board.originY
    });
  }
});
