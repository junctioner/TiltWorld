const LEVELS = [
  {
    name: '直线热身',
    hint: '以当前握持姿态为水平，向右轻倾手机，依次经过检查点后到达终点。',
    grid: [
      '###########',
      '###########',
      '#S.1.....F#',
      '###########',
      '###########',
      '###########',
      '###########'
    ]
  },
  {
    name: '拐个弯',
    hint: '路线先向右、再向下、折返向左，最后抵达右下角。别冲太快。',
    grid: [
      '#############',
      '#S....1...###',
      '#########.###',
      '#########2###',
      '###..3....###',
      '###.#########',
      '###4#########',
      '###........F#',
      '#############'
    ]
  },
  {
    name: '迷宫回环',
    hint: '完整路线：右 → 下 → 右 → 下 → 左 → 下 → 右。稳住手机，逐段通过。',
    grid: [
      '###############',
      '#S.1..#########',
      '#####2#########',
      '#####...3...###',
      '###########.###',
      '###########4###',
      '#######..5..###',
      '#######.#######',
      '#######6#######',
      '#######......F#',
      '###############'
    ]
  }
];

// 规范化网格：行列数从网格本身推导，长度不足的行用墙 '#' 补齐，
// 保证渲染层与物理层看到的地图完全一致。
function normalizeGrid(raw) {
  const source = Array.isArray(raw.grid) ? raw.grid : [];
  let cols = 0;
  for (let i = 0; i < source.length; i += 1) {
    cols = Math.max(cols, String(source[i] || '').length);
  }

  const grid = source.map(function (line, index) {
    const row = String(line || '');
    if (row.length < cols) {
      console.warn('[levels] "' + raw.name + '" 第 ' + index + ' 行长度不足，已用墙补齐');
      return row + new Array(cols - row.length + 1).join('#');
    }
    return row;
  });

  if ((raw.cols && raw.cols !== cols) || (raw.rows && raw.rows !== grid.length)) {
    console.warn('[levels] "' + raw.name + '" 声明的 cols/rows 与网格不一致，以网格为准');
  }

  return { grid: grid, cols: cols, rows: grid.length };
}

function parseLevel(raw) {
  const start = { x: 1, y: 1 };
  const finish = { x: 1, y: 1 };
  const checkpoints = [];
  const normalized = normalizeGrid(raw);
  let hasStart = false;
  let hasFinish = false;

  for (let y = 0; y < normalized.grid.length; y += 1) {
    const row = normalized.grid[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === 'S') {
        start.x = x;
        start.y = y;
        hasStart = true;
      } else if (ch === 'F') {
        finish.x = x;
        finish.y = y;
        hasFinish = true;
      } else if (ch >= '1' && ch <= '9') {
        checkpoints.push({ x: x, y: y, order: Number(ch), label: ch });
      }
    }
  }

  if (!hasStart || !hasFinish) {
    console.warn('[levels] "' + raw.name + '" 缺少起点 S 或终点 F');
  }

  checkpoints.sort(function (a, b) {
    return a.order - b.order;
  });

  return {
    name: raw.name,
    hint: raw.hint,
    cols: normalized.cols,
    rows: normalized.rows,
    grid: normalized.grid,
    start: start,
    finish: finish,
    checkpoints: checkpoints
  };
}

function prepareLevels() {
  return LEVELS.map(parseLevel);
}

module.exports = {
  LEVELS: LEVELS,
  prepareLevels: prepareLevels
};
