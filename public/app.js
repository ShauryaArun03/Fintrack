(function () {
  'use strict';

  var EXPENSE_CATS = ['Food', 'Rent', 'Transport', 'Shopping', 'Bills', 'Health', 'Entertainment', 'Other'];
  var INCOME_CATS = ['Salary', 'Freelance', 'Investments', 'Gift', 'Other'];
  var COLORS = {
    Food: '#c98a5a', Rent: '#8196a6', Transport: '#5f8fae', Shopping: '#b8675e',
    Bills: '#b39a52', Health: '#c4746c', Entertainment: '#8d7fa6', Other: '#6b7280',
    Salary: '#6aa97c', Freelance: '#8ccf9a', Investments: '#4fb3b3', Gift: '#d99ab0'
  };

  var state = { transactions: [], budgets: {} };
  var viewMonth = monthKey(new Date());
  var catChart = null, trendChart = null;

  var $ = function (id) { return document.getElementById(id); };
  var inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
  var money = function (n) { return inr.format(n); };

  function api(method, url, body) {
    return fetch(url, {
      method: method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined
    }).then(function (res) {
      if (res.status === 204) return null;
      return res.json().then(function (data) {
        if (!res.ok) throw new Error(data.error || 'Request failed');
        return data;
      });
    });
  }
  function fail(err) { alert('Could not save: ' + err.message); }

  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function monthKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function todayStr() { var d = new Date(); return monthKey(d) + '-' + pad(d.getDate()); }
  function shiftMonth(key, delta) {
    var p = key.split('-');
    return monthKey(new Date(+p[0], +p[1] - 1 + delta, 1));
  }
  function monthLabel(key) {
    var p = key.split('-');
    return new Date(+p[0], +p[1] - 1, 1).toLocaleString('en-IN', { month: 'short', year: '2-digit' });
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function budgetFor(month) {
    return state.budgets[month] || { total: 0, cats: {} };
  }
  function txOfMonth(month) {
    return state.transactions.filter(function (t) { return t.date.slice(0, 7) === month; });
  }
  function totals(list) {
    var inc = 0, exp = 0, byCat = {};
    list.forEach(function (t) {
      if (t.type === 'income') inc += t.amount;
      else { exp += t.amount; byCat[t.category] = (byCat[t.category] || 0) + t.amount; }
    });
    return { income: inc, expense: exp, byCat: byCat };
  }

  /* ---------- form setup ---------- */
  function fillCategories() {
    var type = document.querySelector('input[name="type"]:checked').value;
    var cats = type === 'income' ? INCOME_CATS : EXPENSE_CATS;
    $('txCategory').innerHTML = cats.map(function (c) {
      return '<option>' + c + '</option>';
    }).join('');
  }

  function addTransaction(e) {
    e.preventDefault();
    var amount = parseFloat($('txAmount').value);
    if (!(amount > 0)) return;
    var date = $('txDate').value;
    api('POST', '/api/transactions', {
      type: document.querySelector('input[name="type"]:checked').value,
      amount: amount,
      category: $('txCategory').value,
      date: date,
      note: $('txNote').value.trim()
    }).then(function (tx) {
      state.transactions.push(tx);
      $('txAmount').value = '';
      $('txNote').value = '';
      viewMonth = date.slice(0, 7);
      render();
    }).catch(fail);
  }

  function saveBudget(e) {
    e.preventDefault();
    var cats = {};
    document.querySelectorAll('#catBudgets input').forEach(function (inp) {
      var v = Math.max(0, parseFloat(inp.value) || 0);
      if (v > 0) cats[inp.dataset.cat] = v;
    });
    var total = Math.max(0, parseFloat($('budgetTotal').value) || 0);
    api('PUT', '/api/budgets/' + viewMonth, { total: total, cats: cats }).then(function (b) {
      state.budgets[viewMonth] = b;
      render();
    }).catch(fail);
  }

  /* ---------- rendering ---------- */
  function statusOf(spent, limit) {
    if (!limit) return { cls: 'none', text: 'No limit', pct: 0 };
    var pct = spent / limit * 100;
    if (pct > 100) return { cls: 'over', text: 'Over by ' + money(spent - limit), pct: pct };
    if (pct >= 80) return { cls: 'warn', text: 'Near limit', pct: pct };
    return { cls: 'ok', text: 'On track', pct: pct };
  }

  function render() {
    $('monthInput').value = viewMonth;
    var list = txOfMonth(viewMonth);
    var t = totals(list);
    var bud = budgetFor(viewMonth);

    $('sumIncome').textContent = money(t.income);
    $('sumExpense').textContent = money(t.expense);
    var bal = t.income - t.expense;
    $('sumBalance').textContent = money(bal);
    $('sumBalance').className = bal < 0 ? 'neg' : 'pos';
    $('sumCount').textContent = list.length;
    $('sumRate').textContent = t.income > 0 ? Math.round(bal / t.income * 100) + '%' : '—';

    renderBudget(t, bud);
    renderAnalysis(t, bud);
    renderList(list);
    renderCharts(t);
  }

  function renderBudget(t, bud) {
    var st = statusOf(t.expense, bud.total);
    $('budgetTotal').value = bud.total || '';
    if (bud.total) {
      $('overallBar').innerHTML =
        '<div class="bar-label"><span>' + money(t.expense) + ' of ' + money(bud.total) + '</span><span>' +
        Math.round(st.pct) + '%</span></div><div class="bar ' + st.cls + '"><i style="width:' +
        Math.min(100, st.pct) + '%"></i></div>';
    } else {
      $('overallBar').innerHTML = '<p class="empty">Set an overall limit to track this month.</p>';
    }
    $('catBudgets').innerHTML = EXPENSE_CATS.map(function (c) {
      return '<label>' + c + '<input type="number" min="0" step="100" data-cat="' + c +
        '" placeholder="No limit" value="' + (bud.cats[c] || '') + '"></label>';
    }).join('');
  }

  function renderAnalysis(t, bud) {
    var rows = EXPENSE_CATS.filter(function (c) { return t.byCat[c] || bud.cats[c]; })
      .sort(function (a, b) { return (t.byCat[b] || 0) - (t.byCat[a] || 0); });
    if (!rows.length) {
      $('analysisBody').innerHTML = '<tr><td colspan="5" class="empty">Nothing to analyse yet.</td></tr>';
      return;
    }
    $('analysisBody').innerHTML = rows.map(function (c) {
      var spent = t.byCat[c] || 0, limit = bud.cats[c] || 0, st = statusOf(spent, limit);
      var share = t.expense ? Math.round(spent / t.expense * 100) : 0;
      return '<tr><td><span class="dot" style="display:inline-block;background:' + COLORS[c] +
        ';margin-right:8px"></span>' + c + '</td><td>' + money(spent) + '</td><td>' + share + '%</td><td>' +
        (limit ? money(limit) : '—') + '</td><td><span class="pill ' + st.cls + '">' + st.text + '</span></td></tr>';
    }).join('');
  }

  function renderList(list) {
    var type = $('filterType').value;
    var items = list.filter(function (x) { return type === 'all' || x.type === type; })
      .sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; });
    $('txEmpty').hidden = items.length > 0;
    $('txList').innerHTML = items.map(function (x) {
      var sign = x.type === 'income' ? '+' : '−';
      return '<li><span class="dot" style="background:' + (COLORS[x.category] || '#94a3b8') + '"></span>' +
        '<div class="tx-main"><b>' + esc(x.note || x.category) + '</b><small>' + x.category + ' · ' +
        new Date(x.date + 'T00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) + '</small></div>' +
        '<span class="tx-amt ' + (x.type === 'income' ? 'pos' : 'neg') + '">' + sign + money(x.amount) + '</span>' +
        '<button class="del" data-id="' + x.id + '" aria-label="Delete transaction">×</button></li>';
    }).join('');
  }

  function renderCharts(t) {
    if (typeof Chart === 'undefined') return; // CDN unavailable (offline)

    Chart.defaults.color = '#9a9a9a';
    Chart.defaults.borderColor = '#2a2d30';
    Chart.defaults.font.family = 'Segoe UI, system-ui, sans-serif';
    var cats = Object.keys(t.byCat);
    $('catEmpty').hidden = cats.length > 0;
    var catData = {
      labels: cats,
      datasets: [{ data: cats.map(function (c) { return t.byCat[c]; }),
        backgroundColor: cats.map(function (c) { return COLORS[c]; }), borderWidth: 2, borderColor: '#000' }]
    };
    if (catChart) { catChart.data = catData; catChart.update(); }
    else catChart = new Chart($('catChart'), {
      type: 'doughnut', data: catData,
      options: { responsive: true, maintainAspectRatio: false, cutout: '62%',
        plugins: { legend: { position: 'bottom' },
          tooltip: { callbacks: { label: function (c) { return ' ' + c.label + ': ' + money(c.parsed); } } } } }
    });

    var months = [], inc = [], exp = [];
    for (var i = 5; i >= 0; i--) {
      var m = shiftMonth(viewMonth, -i), tt = totals(txOfMonth(m));
      months.push(monthLabel(m)); inc.push(tt.income); exp.push(tt.expense);
    }
    var hasTrend = inc.concat(exp).some(function (v) { return v > 0; });
    $('trendEmpty').hidden = hasTrend;
    function fillGrad(color) {
      return function (ctx) {
        var ch = ctx.chart, area = ch.chartArea;
        if (!area) return 'transparent';
        var g = ch.ctx.createLinearGradient(0, area.top, 0, area.bottom);
        g.addColorStop(0, color + '55'); g.addColorStop(1, color + '00');
        return g;
      };
    }
    function line(label, data, color, dashed) {
      return { label: label, data: data, borderColor: color, backgroundColor: fillGrad(color), fill: true,
        tension: 0.4, borderWidth: 2.5, pointRadius: 0, pointHoverRadius: dashed ? 0 : 5,
        pointBackgroundColor: color, borderDash: dashed ? [6, 6] : [] };
    }
    // With no data yet, draw a faint dashed sample curve instead of an empty grid.
    var sample = [2, 3, 2.6, 4, 3.6, 5.2];
    var trendData = { labels: months, datasets: hasTrend
      ? [line('Income', inc, '#6aa97c'), line('Expenses', exp, '#c27744')]
      : [line('Sample', sample, '#5a5f64', true)] };
    if (trendChart && trendChart.$sample === !hasTrend) { trendChart.data = trendData; trendChart.update(); return; }
    if (trendChart) trendChart.destroy();
    trendChart = new Chart($('trendChart'), {
      type: 'line', data: trendData,
      options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, border: { display: false } },
          y: { display: hasTrend, beginAtZero: true, grid: { color: '#1c1f21' }, border: { display: false },
            ticks: { maxTicksLimit: 5, callback: function (v) { return v >= 1000 ? '₹' + v / 1000 + 'k' : '₹' + v; } } }
        },
        plugins: {
          legend: { display: hasTrend, position: 'bottom', labels: { usePointStyle: true, pointStyle: 'line', boxWidth: 26, padding: 18 } },
          tooltip: { enabled: hasTrend, callbacks: { label: function (c) { return ' ' + c.dataset.label + ': ' + money(c.parsed.y); } } } } }
    });
    trendChart.$sample = !hasTrend;
  }

  function exportCsv() {
    var rows = [['Date', 'Type', 'Category', 'Amount', 'Note']];
    txOfMonth(viewMonth).forEach(function (x) {
      rows.push([x.date, x.type, x.category, x.amount, '"' + x.note.replace(/"/g, '""') + '"']);
    });
    var blob = new Blob([rows.map(function (r) { return r.join(','); }).join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'fintrack-' + viewMonth + '.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  /* ---------- events ---------- */
  document.querySelectorAll('input[name="type"]').forEach(function (r) { r.addEventListener('change', fillCategories); });
  $('txForm').addEventListener('submit', addTransaction);
  $('budgetForm').addEventListener('submit', saveBudget);
  $('prevMonth').addEventListener('click', function () { viewMonth = shiftMonth(viewMonth, -1); render(); });
  $('nextMonth').addEventListener('click', function () { viewMonth = shiftMonth(viewMonth, 1); render(); });
  $('monthInput').addEventListener('change', function (e) { if (e.target.value) { viewMonth = e.target.value; render(); } });
  $('filterType').addEventListener('change', render);
  $('exportBtn').addEventListener('click', exportCsv);
  $('txList').addEventListener('click', function (e) {
    var btn = e.target.closest('.del');
    if (!btn) return;
    api('DELETE', '/api/transactions/' + encodeURIComponent(btn.dataset.id)).then(function () {
      state.transactions = state.transactions.filter(function (x) { return x.id !== btn.dataset.id; });
      render();
    }).catch(fail);
  });

  $('txDate').value = todayStr();
  fillCategories();
  render();
  Promise.all([api('GET', '/api/transactions'), api('GET', '/api/budgets')]).then(function (r) {
    state.transactions = r[0];
    state.budgets = r[1];
    render();
  }).catch(function (err) {
    $('txEmpty').hidden = false;
    $('txEmpty').textContent = 'Could not load data: ' + err.message + '. Is the server running?';
  });
})();
