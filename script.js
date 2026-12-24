/*
  Jatin Arora: personal site. Behavior.

  Everything here is an enhancement. The page reads in full without it, and
  the figure at the top has a drawn, still version in the HTML.

  1. The figure: a field of points, a query point, and lines to its k nearest
     neighbors. It is a sketch of nearest-neighbor search, not data.
  2. The color theme switch.
  3. The current-section marker in the header.
  4. The small-screen menu and the copy-email button.
*/
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;
  var TAU = Math.PI * 2;

  function media(query) {
    return window.matchMedia ? window.matchMedia(query) : { matches: false };
  }

  function listen(query, handler) {
    if (query.addEventListener) {
      query.addEventListener('change', handler);
    } else if (query.addListener) {
      query.addListener(handler);
    }
  }

  function clamp(value, low, high) {
    return value < low ? low : value > high ? high : value;
  }

  /* ---------- 1. The figure ---------- */

  // A small seeded generator, so the field is the same on every visit.
  function seeded(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Points in a unit square. Most sit in clusters, the way embedded items do,
  // and are placed inside the plot area beside (or under) the opening line.
  // The rest are strays scattered over the whole figure.
  // Each cluster is [x, y, spread x, spread y, share].
  function makePoints(count, seed) {
    var rnd = seeded(seed);
    var clusters = [
      [0.19, 0.20, 0.050, 0.060, 1.0],
      [0.50, 0.14, 0.065, 0.040, 0.8],
      [0.81, 0.24, 0.045, 0.070, 1.0],
      [0.35, 0.47, 0.055, 0.060, 1.2],
      [0.67, 0.52, 0.070, 0.070, 1.5],
      [0.91, 0.60, 0.030, 0.065, 0.6],
      [0.17, 0.76, 0.055, 0.055, 0.9],
      [0.48, 0.83, 0.075, 0.045, 1.1],
      [0.80, 0.86, 0.045, 0.040, 0.7]
    ];
    var shares = 0;
    var i;
    for (i = 0; i < clusters.length; i++) {
      shares += clusters[i][4];
    }

    function normal() {
      var u = 1 - rnd();
      var v = rnd();
      return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
    }

    function cluster() {
      var pick = rnd() * shares;
      for (var j = 0; j < clusters.length; j++) {
        pick -= clusters[j][4];
        if (pick <= 0) {
          return clusters[j];
        }
      }
      return clusters[0];
    }

    var out = [];
    var guard = count * 80;
    while (out.length < count && guard-- > 0) {
      var stray = rnd() < 0.22;
      var x;
      var y;
      if (stray || rnd() < 0.08) {
        x = 0.02 + rnd() * 0.96;
        y = 0.05 + rnd() * 0.9;
      } else {
        var c = cluster();
        x = c[0] + normal() * c[2];
        y = c[1] + normal() * c[3];
        if (x < 0.02 || x > 0.98 || y < 0.03 || y > 0.97) {
          continue;
        }
      }
      var crowded = false;
      for (i = 0; i < out.length; i++) {
        if (out[i].stray === stray) {
          var dx = out[i].x - x;
          var dy = out[i].y - y;
          if (dx * dx + dy * dy < 0.0012) {
            crowded = true;
            break;
          }
        }
      }
      if (crowded) {
        continue;
      }
      out.push({
        x: x,
        y: y,
        stray: stray,
        weight: (rnd() * 3) | 0,
        a: rnd() * TAU,
        b: rnd() * TAU,
        pace: 0.5 + rnd(),
        sway: 1.5 + rnd() * 3.5,
        hx: 0,
        hy: 0,
        px: 0,
        py: 0,
        d: 0,
        heat: 0,
        rank: 0,
        skip: false
      });
    }
    return out;
  }

  // The live figure.
  function startField(hero) {
    var canvas = hero.querySelector('.field');
    var ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null;
    if (!ctx) {
      return;
    }

    var copy = hero.querySelector('.hero-copy');
    var fig = hero.querySelector('.fig');
    var controls = hero.querySelector('.fig-ctl');
    var kOut = hero.querySelector('.k-out');
    var kText = hero.querySelector('[data-k-text]');
    var hint = hero.querySelector('[data-hint]');
    var playButton = hero.querySelector('[data-play]');
    var fewerButton = hero.querySelector('[data-k="-1"]');
    var moreButton = hero.querySelector('[data-k="1"]');
    // Small type that the points keep clear of.
    var smallType = hero.querySelectorAll('.lede, .profiles, .fig-text');

    var INK = '243, 241, 234';
    var SPARK = '255, 106, 58';
    var SPACE = '#0b0c0f';
    var FONT = '500 11px ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace';
    var RADIUS = [1.3, 1.9, 2.6];
    var ALPHA = [0.4, 0.6, 0.86];
    var WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
    var K_MIN = 1;
    var K_MAX = 12;
    var IDLE_AFTER = 2200;
    var TYPE_MARGIN = 6;

    var rnd = seeded(872);
    var all = makePoints(620, 2409);
    var order = [];
    var labels = [];
    var n = 0;
    var w = 0;
    var h = 0;
    var dpr = 1;
    var k = 8;

    var q = { x: 0, y: 0 };
    var target = { x: 0, y: 0 };
    // plot: where the clustered points sit. stage: where the query wanders.
    var plot = { x0: 0, y0: 0, x1: 0, y1: 0 };
    var stage = { x0: 0, y0: 0, x1: 0, y1: 0 };
    var reach = 0;
    var corner = 0;

    var reduceMotion = media('(prefers-reduced-motion: reduce)');
    // The same width at which styles.css moves the copy to the left.
    var sideLayout = media('(min-width: 60rem)');
    var canHover = media('(hover: hover)');
    var playing = !reduceMotion.matches;
    var onScreen = true;
    var snap = true;
    var clock = 0;
    var last = 0;
    var raf = 0;
    var pointerAt = -1e9;
    var nextMove = 0;

    function measure() {
      var box = hero.getBoundingClientRect();
      var text = copy.getBoundingClientRect();
      var foot = fig.getBoundingClientRect();
      var headBottom = parseFloat(window.getComputedStyle(hero).paddingTop) || 0;
      var textRight = text.right - box.left;
      var textBottom = text.bottom - box.top;
      var figTop = foot.top - box.top;

      if (sideLayout.matches) {
        // Room beside the copy: the plot takes the right side.
        plot = { x0: textRight + 36, x1: w - 14, y0: headBottom + 14, y1: figTop - 4 };
        hero.style.setProperty('--veil-x', Math.round(textRight) + 'px');
      } else {
        // Narrow screens: the plot takes the band under the copy.
        plot = { x0: 12, x1: w - 12, y0: textBottom + 14, y1: figTop - 4 };
        hero.style.setProperty('--veil-y', Math.round(textBottom) + 'px');
        hero.style.setProperty('--fig-h', Math.round(h - figTop) + 'px');
      }
      if (plot.y1 - plot.y0 < 90 || plot.x1 - plot.x0 < 140) {
        plot = { x0: 12, x1: w - 12, y0: headBottom + 14, y1: Math.max(headBottom + 120, h - 20) };
      }
      var inset = Math.min(34, (plot.x1 - plot.x0) * 0.08, (plot.y1 - plot.y0) * 0.14);
      stage = { x0: plot.x0 + inset, x1: plot.x1 - inset, y0: plot.y0 + inset, y1: plot.y1 - inset };
    }

    // A point whose home lies behind small type is left out of the figure,
    // so that none can read as a full stop or a separator. The margin allows
    // for its size and its sway, so it never drifts in either.
    function clearType() {
      var box = hero.getBoundingClientRect();
      var boxes = [];
      var i;
      for (i = 0; i < smallType.length; i++) {
        var type = smallType[i].getBoundingClientRect();
        if (type.width > 0 && type.height > 0) {
          boxes.push([type.left - box.left, type.top - box.top, type.right - box.left, type.bottom - box.top]);
        }
      }
      for (i = 0; i < all.length; i++) {
        var p = all[i];
        var margin = TYPE_MARGIN + RADIUS[p.weight] + p.sway;
        p.skip = false;
        for (var j = 0; j < boxes.length && !p.skip; j++) {
          var b = boxes[j];
          p.skip = p.hx > b[0] - margin && p.hx < b[2] + margin && p.hy > b[1] - margin && p.hy < b[3] + margin;
        }
        if (p.skip) {
          p.heat = 0;
        }
      }
    }

    function resize() {
      var box = hero.getBoundingClientRect();
      var nw = Math.round(box.width);
      var nh = Math.round(box.height);
      if (nw < 1 || nh < 1) {
        return;
      }
      var first = w === 0;
      var before = plot;
      var fx = first ? 0.44 : (q.x - before.x0) / (before.x1 - before.x0);
      var fy = first ? 0.5 : (q.y - before.y0) / (before.y1 - before.y0);
      w = nw;
      h = nh;
      measure();
      // Sharp on dense screens, without an oversized canvas on very large ones.
      var ratio = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(6e6 / (w * h))));
      if (!first && ratio === dpr &&
          before.x0 === plot.x0 && before.x1 === plot.x1 && before.y0 === plot.y0 && before.y1 === plot.y1 &&
          canvas.width === Math.round(w * dpr) && canvas.height === Math.round(h * dpr)) {
        return;
      }
      dpr = ratio;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);

      var plotW = plot.x1 - plot.x0;
      var plotH = plot.y1 - plot.y0;
      n = clamp(Math.round((plotW * plotH) / 2500 + (w * h) / 11000), 60, all.length);
      for (var i = 0; i < all.length; i++) {
        var p = all[i];
        if (p.stray) {
          p.hx = p.x * w;
          p.hy = p.y * h;
        } else {
          p.hx = plot.x0 + p.x * plotW;
          p.hy = plot.y0 + p.y * plotH;
        }
        if (i >= n) {
          p.heat = 0;
        }
      }
      clearType();
      // The query keeps its place within the plot.
      q.x = plot.x0 + clamp(fx, 0, 1) * plotW;
      q.y = plot.y0 + clamp(fy, 0, 1) * plotH;
      target.x = q.x;
      target.y = q.y;
      snap = true;
      paint();
    }

    // When nobody is steering, the query visits places by itself.
    function wander(now) {
      if (now < nextMove) {
        return;
      }
      var x = 0;
      var y = 0;
      var found = false;
      for (var tries = 0; tries < 40 && !found; tries++) {
        var p = all[(rnd() * n) | 0];
        x = p.px + (rnd() - 0.5) * 70;
        y = p.py + (rnd() - 0.5) * 70;
        var dx = x - q.x;
        var dy = y - q.y;
        found = x > stage.x0 && x < stage.x1 && y > stage.y0 && y < stage.y1 && dx * dx + dy * dy > 110 * 110;
      }
      if (!found) {
        x = stage.x0 + rnd() * (stage.x1 - stage.x0);
        y = stage.y0 + rnd() * (stage.y1 - stage.y0);
      }
      target.x = x;
      target.y = y;
      nextMove = now + 2800 + rnd() * 1900;
    }

    function step(now) {
      raf = 0;
      var dt = Math.min(50, Math.max(0, now - last));
      last = now;
      var steering = now - pointerAt < IDLE_AFTER;

      if (playing) {
        clock += dt;
      }

      // Where every point is right now.
      var t = clock / 1000;
      var i;
      var p;
      for (i = 0; i < n; i++) {
        p = all[i];
        p.px = p.hx + Math.cos(p.a + t * p.pace * 0.55) * p.sway;
        p.py = p.hy + Math.sin(p.b + t * p.pace * 0.45) * p.sway;
      }

      if (playing && !steering) {
        wander(now);
      }

      // The query eases towards where it was sent.
      var ease = snap ? 1 : 1 - Math.exp(-dt / (steering ? 85 : 420));
      q.x += (target.x - q.x) * ease;
      q.y += (target.y - q.y) * ease;

      // Nearest neighbors by plain distance: sort all points, keep the first k.
      var shown = 0;
      for (i = 0; i < n; i++) {
        p = all[i];
        p.rank = 0;
        if (p.skip) {
          continue;
        }
        var dx = p.px - q.x;
        var dy = p.py - q.y;
        p.d = Math.sqrt(dx * dx + dy * dy);
        order[shown++] = p;
      }
      order.length = shown;
      order.sort(function (m, o) {
        return m.d - o.d;
      });
      var kk = Math.min(k, shown);
      for (i = 0; i < kk; i++) {
        order[i].rank = i + 1;
      }

      var glow = snap ? 1 : 1 - Math.exp(-dt / 110);
      var moving = false;
      for (i = 0; i < n; i++) {
        p = all[i];
        var goal = p.rank ? 1 : 0;
        if (p.heat !== goal) {
          p.heat += (goal - p.heat) * glow;
          if (Math.abs(goal - p.heat) < 0.004) {
            p.heat = goal;
          } else {
            moving = true;
          }
        }
      }
      var far = kk ? order[kk - 1].d : 0;
      reach += (far - reach) * (snap ? 1 : 1 - Math.exp(-dt / 140));
      if (Math.abs(far - reach) > 0.3) {
        moving = true;
      }
      if (Math.abs(target.x - q.x) > 0.3 || Math.abs(target.y - q.y) > 0.3) {
        moving = true;
      }
      snap = false;

      draw(kk);

      if ((playing && onScreen) || moving) {
        raf = window.requestAnimationFrame(step);
      }
    }

    function draw(kk) {
      var i;
      var p;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Quiet points, in three weights.
      for (var band = 0; band < 3; band++) {
        var r = RADIUS[band];
        ctx.beginPath();
        for (i = 0; i < n; i++) {
          p = all[i];
          if (p.weight === band && !p.skip) {
            ctx.moveTo(p.px + r, p.py);
            ctx.arc(p.px, p.py, r, 0, TAU);
          }
        }
        ctx.fillStyle = 'rgba(' + INK + ', ' + ALPHA[band] + ')';
        ctx.fill();
      }

      // Corner marks frame the plot, as on a printed figure.
      var m = 9;
      ctx.beginPath();
      ctx.moveTo(plot.x0, plot.y0 + m);
      ctx.lineTo(plot.x0, plot.y0);
      ctx.lineTo(plot.x0 + m, plot.y0);
      ctx.moveTo(plot.x1 - m, plot.y0);
      ctx.lineTo(plot.x1, plot.y0);
      ctx.lineTo(plot.x1, plot.y0 + m);
      ctx.moveTo(plot.x1, plot.y1 - m);
      ctx.lineTo(plot.x1, plot.y1);
      ctx.lineTo(plot.x1 - m, plot.y1);
      ctx.moveTo(plot.x0 + m, plot.y1);
      ctx.lineTo(plot.x0, plot.y1);
      ctx.lineTo(plot.x0, plot.y1 - m);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(' + INK + ', 0.34)';
      ctx.stroke();

      // A faint pool of light under the query.
      var pool = Math.max(120, reach * 1.9);
      var light = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, pool);
      light.addColorStop(0, 'rgba(' + SPARK + ', 0.13)');
      light.addColorStop(1, 'rgba(' + SPARK + ', 0)');
      ctx.fillStyle = light;
      ctx.fillRect(q.x - pool, q.y - pool, pool * 2, pool * 2);

      // How far the search reaches: a circle through the k-th neighbor.
      if (reach > 14) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, reach, 0, TAU);
        ctx.setLineDash([2, 6]);
        ctx.lineWidth = 1;
        ctx.strokeStyle = 'rgba(' + SPARK + ', 0.34)';
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Links and lit neighbors. Heat fades them in and out.
      ctx.lineWidth = 1.2;
      for (i = 0; i < n; i++) {
        p = all[i];
        if (p.heat <= 0) {
          continue;
        }
        var len = p.d || 1;
        var ux = (p.px - q.x) / len;
        var uy = (p.py - q.y) / len;
        if (len > 12) {
          ctx.beginPath();
          ctx.moveTo(q.x + ux * 11, q.y + uy * 11);
          ctx.lineTo(p.px, p.py);
          ctx.strokeStyle = 'rgba(' + SPARK + ', ' + (0.78 * p.heat).toFixed(3) + ')';
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(p.px, p.py, 8.5, 0, TAU);
        ctx.fillStyle = 'rgba(' + SPARK + ', ' + (0.16 * p.heat).toFixed(3) + ')';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(p.px, p.py, RADIUS[p.weight] + 1.5 * p.heat, 0, TAU);
        ctx.fillStyle = 'rgba(' + SPARK + ', ' + (0.35 + 0.65 * p.heat).toFixed(3) + ')';
        ctx.fill();
      }

      // Rank of each neighbor, nearest first. Two neighbors on almost the
      // same spot would print one number over the other, so a number that
      // would touch one already drawn is left out.
      ctx.font = FONT;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      var drawn = 0;
      for (i = 0; i < kk; i++) {
        p = order[i];
        if (p.heat < 0.05 || p.d < 26) {
          continue;
        }
        var lx = p.px + ((p.px - q.x) / p.d) * 15;
        var ly = p.py + ((p.py - q.y) / p.d) * 15;
        // Half the width of the number: a digit is about 7px wide.
        var half = i > 8 ? 7 : 3.5;
        var clear = true;
        for (var j = 0; j < drawn && clear; j += 3) {
          clear = Math.abs(lx - labels[j]) >= half + labels[j + 2] + 2 || Math.abs(ly - labels[j + 1]) >= 10;
        }
        if (!clear) {
          continue;
        }
        labels[drawn] = lx;
        labels[drawn + 1] = ly;
        labels[drawn + 2] = half;
        drawn += 3;
        ctx.fillStyle = 'rgba(' + INK + ', ' + (0.86 * p.heat).toFixed(3) + ')';
        ctx.fillText(String(i + 1), lx, ly);
      }

      // The query: a ring with a center dot and four ticks.
      ctx.beginPath();
      ctx.arc(q.x, q.y, 10, 0, TAU);
      ctx.fillStyle = SPACE;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(' + INK + ', 0.96)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(q.x, q.y, 3, 0, TAU);
      ctx.fillStyle = 'rgb(' + SPARK + ')';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(q.x - 19, q.y);
      ctx.lineTo(q.x - 14, q.y);
      ctx.moveTo(q.x + 14, q.y);
      ctx.lineTo(q.x + 19, q.y);
      ctx.moveTo(q.x, q.y - 19);
      ctx.lineTo(q.x, q.y - 14);
      ctx.moveTo(q.x, q.y + 14);
      ctx.lineTo(q.x, q.y + 19);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(' + INK + ', 0.6)';
      ctx.stroke();

      // The label takes whichever corner around the query is emptiest, and
      // only changes corner when another is clearly better, so it does not flit.
      // Corners: 0 upper right, 1 upper left, 2 lower right, 3 lower left.
      var crowd = [0, 0, 0, 0];
      var c;
      for (i = 0; i < kk; i++) {
        p = order[i];
        if (p.d < 80) {
          c = (p.px < q.x ? 1 : 0) + (p.py > q.y ? 2 : 0);
          crowd[c] += 80 - p.d;
        }
      }
      if (q.x > w - 76) {
        crowd[0] += 1000;
        crowd[2] += 1000;
      }
      if (q.x < 76) {
        crowd[1] += 1000;
        crowd[3] += 1000;
      }
      if (q.y < 44) {
        crowd[0] += 1000;
        crowd[1] += 1000;
      }
      if (q.y > h - 44) {
        crowd[2] += 1000;
        crowd[3] += 1000;
      }
      for (c = 0; c < 4; c++) {
        if (crowd[c] < crowd[corner] - 24) {
          corner = c;
        }
      }
      ctx.textAlign = corner % 2 ? 'right' : 'left';
      ctx.fillStyle = 'rgba(' + INK + ', 0.82)';
      ctx.fillText('query', q.x + (corner % 2 ? -17 : 17), q.y + (corner > 1 ? 19 : -17));
    }

    function wake() {
      if (!raf) {
        last = window.performance.now();
        raf = window.requestAnimationFrame(step);
      }
    }

    // Draws at once, without waiting for the next frame: used when the
    // canvas has just been sized, so it is never seen empty.
    function paint() {
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      last = window.performance.now();
      step(last);
    }

    // The query follows the pointer, but stays inside the plot: it is never
    // drawn under the copy or the controls.
    function sendTo(event) {
      var box = canvas.getBoundingClientRect();
      target.x = clamp(event.clientX - box.left, stage.x0, stage.x1);
      target.y = clamp(event.clientY - box.top, stage.y0, stage.y1);
    }

    // Text is only written when it changes, so nothing is announced twice.
    function say(element, text) {
      if (element && element.textContent !== text) {
        element.textContent = text;
      }
    }

    // A step button at the end of its range says so. It is not disabled
    // outright, so keyboard focus stays where it is.
    function limit(button, atEnd) {
      if (!button) {
        return;
      }
      if (atEnd) {
        button.setAttribute('aria-disabled', 'true');
      } else {
        button.removeAttribute('aria-disabled');
      }
    }

    function describe() {
      say(kOut, 'k = ' + k);
      say(kText, k === 1 ? 'its closest point' : 'its ' + WORDS[k - 1] + ' closest points');
      limit(fewerButton, k <= K_MIN);
      limit(moreButton, k >= K_MAX);
      if (playing) {
        say(hint, canHover.matches ? 'Move the pointer to steer the query.' : 'Tap to move the query.');
      } else {
        say(hint, canHover.matches ? 'Click to place the query.' : 'Tap to place the query.');
      }
      say(playButton, playing ? 'Pause' : 'Play');
      // New words can wrap the caption differently.
      if (w) {
        clearType();
      }
    }

    function setPlaying(value) {
      playing = value;
      nextMove = window.performance.now() + 500;
      describe();
      wake();
    }

    hero.addEventListener('pointermove', function (event) {
      if (!playing) {
        return;
      }
      sendTo(event);
      pointerAt = window.performance.now();
      wake();
    }, { passive: true });

    hero.addEventListener('pointerdown', function (event) {
      if (event.target.closest && event.target.closest('a, button, input, label, summary')) {
        return;
      }
      sendTo(event);
      pointerAt = window.performance.now();
      if (!playing) {
        snap = true;
      }
      wake();
    }, { passive: true });

    hero.addEventListener('pointerleave', function (event) {
      // A finger lifting after a tap also leaves: the query then holds for
      // as long as it does under a resting mouse pointer.
      if (event.pointerType === 'touch') {
        return;
      }
      // Hand back to the wander soon after the pointer goes.
      pointerAt = Math.min(pointerAt, window.performance.now() - IDLE_AFTER + 700);
    }, { passive: true });

    if (controls) {
      controls.addEventListener('click', function (event) {
        var button = event.target.closest ? event.target.closest('button') : null;
        if (!button) {
          return;
        }
        if (button.hasAttribute('data-play')) {
          setPlaying(!playing);
          return;
        }
        var change = parseInt(button.getAttribute('data-k'), 10);
        if (change) {
          k = clamp(k + change, K_MIN, K_MAX);
          describe();
          if (!playing) {
            snap = true;
          }
          wake();
        }
      });
    }

    listen(reduceMotion, function () {
      setPlaying(!reduceMotion.matches);
    });
    listen(canHover, describe);
    listen(sideLayout, resize);

    if ('ResizeObserver' in window) {
      new ResizeObserver(resize).observe(hero);
    } else {
      window.addEventListener('resize', resize);
    }

    // A window dragged to a screen of another density keeps its size on the
    // page, so nothing above fires. A media query for the present density
    // stops matching at that moment; it is asked afresh after each change.
    function watchDensity() {
      if (!window.matchMedia) {
        return;
      }
      var density = window.matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
      var changed = function () {
        if (density.removeEventListener) {
          density.removeEventListener('change', changed);
        } else if (density.removeListener) {
          density.removeListener(changed);
        }
        resize();
        watchDensity();
      };
      listen(density, changed);
    }
    watchDensity();

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        onScreen = entries[entries.length - 1].isIntersecting;
        if (onScreen) {
          wake();
        }
      }).observe(hero);
    }

    nextMove = window.performance.now() + 900;
    describe();
    resize();
    if (controls) {
      controls.hidden = false;
    }
    root.classList.add('has-field');
  }

  var hero = doc.querySelector('.hero');
  if (hero) {
    try {
      startField(hero);
    } catch (error) {
      /* The drawn version in the page stays in place. */
    }
  }

  /* ---------- 2. Color theme ---------- */

  var themeBox = doc.querySelector('.theme');
  if (themeBox) {
    var saved = null;
    try {
      saved = window.localStorage.getItem('ja-theme');
    } catch (error) {
      saved = null;
    }
    var current = saved === 'light' || saved === 'dark' ? saved : 'auto';
    var inputs = themeBox.querySelectorAll('input[name="theme"]');
    Array.prototype.forEach.call(inputs, function (input) {
      input.checked = input.value === current;
      input.addEventListener('change', function () {
        if (!input.checked) {
          return;
        }
        try {
          if (input.value === 'auto') {
            root.removeAttribute('data-theme');
            window.localStorage.removeItem('ja-theme');
          } else {
            root.setAttribute('data-theme', input.value);
            window.localStorage.setItem('ja-theme', input.value);
          }
        } catch (error) {
          /* Storage can be blocked. The choice still holds for this visit. */
        }
      });
    });
  }

  /* ---------- 3. Current section in the header ---------- */

  var navLinks = doc.querySelectorAll('.nav a[href^="#"]');
  var spyTargets = [];
  Array.prototype.forEach.call(navLinks, function (link) {
    var section = doc.getElementById(link.getAttribute('href').slice(1));
    if (section) {
      spyTargets.push({ link: link, section: section });
    }
  });
  if (spyTargets.length) {
    var spyQueued = false;
    var markSection = function () {
      spyQueued = false;
      var line = window.innerHeight * 0.35;
      var chosen = -1;
      spyTargets.forEach(function (item, index) {
        if (item.section.getBoundingClientRect().top <= line) {
          chosen = index;
        }
      });
      if (chosen > -1 && window.innerHeight + window.pageYOffset >= root.scrollHeight - 2) {
        // At the foot of the page the last sections share the screen:
        // mark the one that was asked for, else the last.
        var asked = -1;
        spyTargets.forEach(function (item, index) {
          if (index >= chosen && window.location.hash === '#' + item.section.id) {
            asked = index;
          }
        });
        chosen = asked > -1 ? asked : spyTargets.length - 1;
      }
      spyTargets.forEach(function (item, index) {
        if (index === chosen) {
          item.link.setAttribute('aria-current', 'location');
        } else {
          item.link.removeAttribute('aria-current');
        }
      });
    };
    var queueMark = function () {
      if (!spyQueued) {
        spyQueued = true;
        window.requestAnimationFrame(markSection);
      }
    };
    window.addEventListener('scroll', queueMark, { passive: true });
    window.addEventListener('resize', queueMark);
    window.addEventListener('hashchange', queueMark);
    markSection();
  }

  /* ---------- 4. Small-screen menu and copy button ---------- */

  var menu = doc.querySelector('.menu');
  if (menu) {
    menu.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('a')) {
        menu.removeAttribute('open');
      }
    });
    doc.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && menu.hasAttribute('open')) {
        menu.removeAttribute('open');
        var summary = menu.querySelector('summary');
        if (summary) {
          summary.focus();
        }
      }
    });
    doc.addEventListener('click', function (event) {
      if (menu.hasAttribute('open') && !menu.contains(event.target)) {
        menu.removeAttribute('open');
      }
    });
  }

  var copyButton = doc.querySelector('[data-copy]');
  if (copyButton && window.navigator.clipboard && window.navigator.clipboard.writeText) {
    var copyStatus = doc.querySelector('[data-copy-status]');
    var copyLabel = copyButton.textContent;
    var copyTimer = 0;
    // Shows the outcome on the button and to screen readers, then restores both.
    var copyResult = function (label, status) {
      copyButton.textContent = label;
      if (copyStatus) {
        copyStatus.textContent = status;
      }
      window.clearTimeout(copyTimer);
      copyTimer = window.setTimeout(function () {
        copyButton.textContent = copyLabel;
        if (copyStatus) {
          copyStatus.textContent = '';
        }
      }, 1600);
    };
    copyButton.addEventListener('click', function () {
      window.navigator.clipboard.writeText(copyButton.getAttribute('data-copy')).then(function () {
        copyResult('Copied', 'Email address copied.');
      }, function () {
        // The button stays, so keyboard focus is not lost.
        copyResult('Copy failed', 'Copy failed');
      });
    });
    copyButton.hidden = false;
  }
})();
