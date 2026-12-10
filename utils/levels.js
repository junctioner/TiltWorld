const LEVELS = [
  {
    name: '直线热身',
    hint: '以当前握持姿态为水平，向右轻倾手机，依次经过检查点后到达终点。',
    cols: 11,
    rows: 7,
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
    cols: 13,
    rows: 9,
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
    cols: 15,
    rows: 11,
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

function parseLevel(raw) {
  const start = { x: 1, y: 1 };
  const finish = { x: 1, y: 1 };
  const checkpoints = [];

  for (let y = 0; y < raw.grid.length; y += 1) {
    const row = raw.grid[y];
    for (let x = 0; x < row.length; x += 1) {
      const ch = row[x];
      if (ch === 'S') {
        start.x = x;
        start.y = y;
      } else if (ch === 'F') {
        finish.x = x;
        finish.y = y;
      } else if (ch >= '1' && ch <= '9') {
        checkpoints.push({ x: x, y: y, order: Number(ch), label: ch });
      }
    }
  }

  checkpoints.sort(function (a, b) {
    return a.order - b.order;
  });

  return {
    name: raw.name,
    hint: raw.hint,
    cols: raw.cols,
    rows: raw.rows,
    grid: raw.grid,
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
