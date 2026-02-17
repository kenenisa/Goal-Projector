(() => {
  'use strict';

  // ===== CONSTANTS =====
  const STORAGE_KEY = 'carFundState';
  const MONTH_NAMES = [
    'January','February','March','April','May','June',
    'July','August','September','October','November','December'
  ];

  // ===== DEFAULT STATE =====
  const defaultState = {
    targetAmount: 10000,
    actualBalance: 0,
    incomeSources: [],
    historyLog: []
  };

  // ===== STATE =====
  let state = loadState();
  let calendarYear, calendarMonth; // 0-indexed month
  let projectionChart = null;

  // ===== DOM REFS =====
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => document.querySelectorAll(sel);

  const dom = {
    targetAmount: $('#targetAmount'),
    projectedDate: $('#projectedDate'),
    actualBalance: $('#actualBalance'),
    dailyIncome: $('#dailyIncome'),
    daysRemaining: $('#daysRemaining'),
    progressFill: $('#progressFill'),
    progressPct: $('#progressPct'),
    depositAmount: $('#depositAmount'),
    depositBtn: $('#depositBtn'),
    addIncomeBtn: $('#addIncomeBtn'),
    incomeTableBody: $('#incomeTableBody'),
    noIncomeMsg: $('#noIncomeMsg'),
    incomeModal: $('#incomeModal'),
    modalTitle: $('#modalTitle'),
    incomeForm: $('#incomeForm'),
    incomeId: $('#incomeId'),
    incomeName: $('#incomeName'),
    incomeAmount: $('#incomeAmount'),
    incomeFrequency: $('#incomeFrequency'),
    customDaysGroup: $('#customDaysGroup'),
    incomeCustomDays: $('#incomeCustomDays'),
    incomeStartDate: $('#incomeStartDate'),
    cancelModal: $('#cancelModal'),
    calendarGrid: $('#calendarGrid'),
    calendarMonth: $('#calendarMonth'),
    prevMonth: $('#prevMonth'),
    nextMonth: $('#nextMonth'),
    historyTableBody: $('#historyTableBody'),
    noHistoryMsg: $('#noHistoryMsg'),
    chartCanvas: $('#projectionChart')
  };

  // ===== PERSISTENCE =====
  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return { ...defaultState, ...parsed };
      }
    } catch (e) { /* ignore */ }
    return { ...defaultState, incomeSources: [], historyLog: [] };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // ===== UTILITY =====
  function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function formatCurrency(n) {
    return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  function formatDate(d) {
    return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatDateShort(d) {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }

  function toDateKey(d) {
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
  }

  function stripTime(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function daysBetween(a, b) {
    return Math.round((b - a) / (1000 * 60 * 60 * 24));
  }

  function addDays(d, n) {
    const r = new Date(d);
    r.setDate(r.getDate() + n);
    return r;
  }

  // ===== CALCULATION =====
  function getDailyRate(src) {
    switch (src.frequencyType) {
      case 'weekly': return src.amount / 7;
      case 'biweekly': return src.amount / 14;
      case 'monthly': return src.amount / 30;
      case 'custom': return src.customDays > 0 ? src.amount / src.customDays : 0;
      default: return 0;
    }
  }

  function getActiveDailyRateForDay(date) {
    const d = stripTime(date);
    let total = 0;
    for (const src of state.incomeSources) {
      if (!src.isActive) continue;
      const start = src.startDate ? stripTime(new Date(src.startDate)) : stripTime(new Date(0));
      if (d >= start) {
        total += getDailyRate(src);
      }
    }
    return total;
  }

  function getTotalDailyRate() {
    const today = stripTime(new Date());
    return getActiveDailyRateForDay(today);
  }

  function getProjectedBalanceOnDay(dayOffset) {
    const today = stripTime(new Date());
    let balance = state.actualBalance;
    for (let i = 1; i <= dayOffset; i++) {
      const d = addDays(today, i);
      balance += getActiveDailyRateForDay(d);
    }
    return balance;
  }

  function getDaysRemaining() {
    if (state.actualBalance >= state.targetAmount) return 0;
    const todayDailyRate = getTotalDailyRate();
    if (todayDailyRate <= 0) return Infinity;

    // Walk day by day to account for future-starting income sources
    const today = stripTime(new Date());
    let balance = state.actualBalance;
    let days = 0;
    const maxDays = 3650; // 10 year cap
    while (balance < state.targetAmount && days < maxDays) {
      days++;
      const d = addDays(today, days);
      balance += getActiveDailyRateForDay(d);
    }
    return days >= maxDays ? Infinity : days;
  }

  function getProjectedDate() {
    const days = getDaysRemaining();
    if (days === 0) return { date: new Date(), label: 'Target reached!' };
    if (days === Infinity) return { date: null, label: 'No active income' };
    const d = addDays(new Date(), days);
    return { date: d, label: formatDate(d) };
  }

  // ===== HISTORY =====
  function addLog(type, description) {
    state.historyLog.unshift({
      timestamp: new Date().toISOString(),
      type,
      description
    });
    if (state.historyLog.length > 200) state.historyLog.length = 200;
  }

  // ===== RENDERING =====
  function renderAll() {
    renderStatus();
    renderIncomeTable();
    renderCalendar();
    renderChart();
    renderHistory();
    saveState();
  }

  function renderStatus() {
    dom.targetAmount.value = state.targetAmount;
    dom.actualBalance.value = state.actualBalance;

    const daily = getTotalDailyRate();
    dom.dailyIncome.textContent = formatCurrency(daily);

    const days = getDaysRemaining();
    if (days === 0) {
      dom.daysRemaining.textContent = '0 — Target reached!';
      dom.daysRemaining.style.color = 'var(--green)';
    } else if (days === Infinity) {
      dom.daysRemaining.textContent = '—';
      dom.daysRemaining.style.color = 'var(--text-muted)';
    } else {
      dom.daysRemaining.textContent = days + ' days';
      dom.daysRemaining.style.color = '';
    }

    const proj = getProjectedDate();
    dom.projectedDate.textContent = proj.label;
    if (days === 0) {
      dom.projectedDate.style.color = 'var(--green)';
    } else {
      dom.projectedDate.style.color = '';
    }

    const pct = Math.min(100, (state.actualBalance / state.targetAmount) * 100);
    dom.progressFill.style.width = pct + '%';
    dom.progressPct.textContent = pct.toFixed(1) + '%';
  }

  function renderIncomeTable() {
    const tbody = dom.incomeTableBody;
    tbody.innerHTML = '';

    if (state.incomeSources.length === 0) {
      dom.noIncomeMsg.style.display = '';
      return;
    }
    dom.noIncomeMsg.style.display = 'none';

    for (const src of state.incomeSources) {
      const tr = document.createElement('tr');
      if (!src.isActive) tr.style.opacity = '0.5';

      const freqLabel = src.frequencyType === 'custom'
        ? `Every ${src.customDays} days`
        : src.frequencyType.charAt(0).toUpperCase() + src.frequencyType.slice(1);

      tr.innerHTML = `
        <td>${escHtml(src.name)}</td>
        <td>${formatCurrency(src.amount)}</td>
        <td>${freqLabel}</td>
        <td>${formatCurrency(getDailyRate(src))}/day</td>
        <td>${src.startDate || '—'}</td>
        <td>
          <label class="toggle">
            <input type="checkbox" data-toggle-id="${src.id}" ${src.isActive ? 'checked' : ''}>
            <span class="toggle-slider"></span>
          </label>
        </td>
        <td>
          <button class="btn btn-ghost btn-sm" data-edit-id="${src.id}">Edit</button>
          <button class="btn btn-danger btn-sm" data-delete-id="${src.id}">Del</button>
        </td>
      `;
      tbody.appendChild(tr);
    }
  }

  function escHtml(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  }

  // ===== CALENDAR =====
  function renderCalendar() {
    const grid = dom.calendarGrid;
    // Remove old day cells, keep headers
    grid.querySelectorAll('.cal-day').forEach(el => el.remove());

    const today = stripTime(new Date());
    const year = calendarYear;
    const month = calendarMonth;
    dom.calendarMonth.textContent = MONTH_NAMES[month] + ' ' + year;

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startDow = firstDay.getDay(); // 0=Sun

    // Empty leading cells
    for (let i = 0; i < startDow; i++) {
      const cell = document.createElement('div');
      cell.className = 'cal-day empty';
      grid.appendChild(cell);
    }

    const todayKey = toDateKey(today);
    const targetReachedAlready = state.actualBalance >= state.targetAmount;

    for (let d = 1; d <= lastDay.getDate(); d++) {
      const cellDate = new Date(year, month, d);
      const cellKey = toDateKey(cellDate);
      const dayOffset = daysBetween(today, stripTime(cellDate));

      let projBal;
      if (dayOffset <= 0) {
        projBal = state.actualBalance;
      } else {
        projBal = getProjectedBalanceOnDay(dayOffset);
      }

      const cell = document.createElement('div');
      cell.className = 'cal-day';

      if (dayOffset < 0) cell.classList.add('past');
      if (cellKey === todayKey) {
        cell.classList.add('today');
        if (targetReachedAlready) cell.classList.add('target-reached');
      }
      if (dayOffset >= 0 && projBal >= state.targetAmount) {
        cell.classList.add('target-reached');
      }

      cell.innerHTML = `
        <span class="day-num">${d}</span>
        <span class="day-balance">${dayOffset >= 0 ? formatCurrency(projBal) : ''}</span>
      `;
      grid.appendChild(cell);
    }
  }

  // ===== CHART =====
  function renderChart() {
    const days = getDaysRemaining();
    const chartDays = days === Infinity || days === 0 ? 180 : Math.min(days + 14, 365);
    const today = stripTime(new Date());

    const labels = [];
    const data = [];
    const targetLine = [];

    for (let i = 0; i <= chartDays; i++) {
      const d = addDays(today, i);
      labels.push(formatDateShort(d));
      data.push(parseFloat(getProjectedBalanceOnDay(i).toFixed(2)));
      targetLine.push(state.targetAmount);
    }

    if (projectionChart) {
      projectionChart.data.labels = labels;
      projectionChart.data.datasets[0].data = data;
      projectionChart.data.datasets[1].data = targetLine;
      projectionChart.update();
      return;
    }

    projectionChart = new Chart(dom.chartCanvas, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Projected Balance',
            data,
            borderColor: '#4f8cff',
            backgroundColor: 'rgba(79,140,255,0.08)',
            fill: true,
            tension: 0.1,
            pointRadius: 0,
            borderWidth: 2,
          },
          {
            label: 'Target',
            data: targetLine,
            borderColor: '#34d399',
            borderDash: [8, 4],
            pointRadius: 0,
            borderWidth: 2,
            fill: false,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: { color: '#8b8fa3', font: { size: 12 } }
          },
          tooltip: {
            callbacks: {
              label: (ctx) => ctx.dataset.label + ': ' + formatCurrency(ctx.parsed.y)
            }
          }
        },
        scales: {
          x: {
            ticks: { color: '#8b8fa3', maxTicksLimit: 12, font: { size: 11 } },
            grid: { color: 'rgba(255,255,255,0.04)' }
          },
          y: {
            ticks: {
              color: '#8b8fa3',
              font: { size: 11 },
              callback: (v) => '$' + v.toLocaleString()
            },
            grid: { color: 'rgba(255,255,255,0.04)' }
          }
        }
      }
    });
  }

  // ===== HISTORY =====
  function renderHistory() {
    const tbody = dom.historyTableBody;
    tbody.innerHTML = '';

    if (state.historyLog.length === 0) {
      dom.noHistoryMsg.style.display = '';
      return;
    }
    dom.noHistoryMsg.style.display = 'none';

    for (const entry of state.historyLog) {
      const tr = document.createElement('tr');
      const d = new Date(entry.timestamp);
      tr.innerHTML = `
        <td>${d.toLocaleDateString()} ${d.toLocaleTimeString()}</td>
        <td>${escHtml(entry.type)}</td>
        <td>${escHtml(entry.description)}</td>
      `;
      tbody.appendChild(tr);
    }
  }

  // ===== MODAL =====
  function openModal(src) {
    dom.incomeModal.classList.add('active');
    if (src) {
      dom.modalTitle.textContent = 'Edit Income Source';
      dom.incomeId.value = src.id;
      dom.incomeName.value = src.name;
      dom.incomeAmount.value = src.amount;
      dom.incomeFrequency.value = src.frequencyType;
      dom.incomeCustomDays.value = src.customDays || '';
      dom.incomeStartDate.value = src.startDate || '';
    } else {
      dom.modalTitle.textContent = 'Add Income Source';
      dom.incomeForm.reset();
      dom.incomeId.value = '';
      dom.incomeStartDate.value = toDateKey(new Date());
    }
    toggleCustomDays();
    dom.incomeName.focus();
  }

  function closeModal() {
    dom.incomeModal.classList.remove('active');
  }

  function toggleCustomDays() {
    dom.customDaysGroup.style.display =
      dom.incomeFrequency.value === 'custom' ? '' : 'none';
  }

  // ===== EVENT HANDLERS =====
  function init() {
    const today = new Date();
    calendarYear = today.getFullYear();
    calendarMonth = today.getMonth();

    // Target amount
    dom.targetAmount.addEventListener('change', () => {
      const prev = state.targetAmount;
      state.targetAmount = Math.max(1, parseFloat(dom.targetAmount.value) || 10000);
      addLog('Target Change', `Target changed from ${formatCurrency(prev)} to ${formatCurrency(state.targetAmount)}`);
      renderAll();
    });

    // Actual balance
    dom.actualBalance.addEventListener('change', () => {
      const prev = state.actualBalance;
      state.actualBalance = Math.max(0, parseFloat(dom.actualBalance.value) || 0);
      addLog('Balance Adjustment', `Balance changed from ${formatCurrency(prev)} to ${formatCurrency(state.actualBalance)}`);
      renderAll();
    });

    // Deposit
    dom.depositBtn.addEventListener('click', () => {
      const amount = parseFloat(dom.depositAmount.value) || 0;
      if (amount <= 0) return;
      const prev = state.actualBalance;
      state.actualBalance += amount;
      addLog('Deposit', `Deposited ${formatCurrency(amount)}. Balance: ${formatCurrency(prev)} → ${formatCurrency(state.actualBalance)}`);
      dom.depositAmount.value = '';
      renderAll();
    });

    // Add income button
    dom.addIncomeBtn.addEventListener('click', () => openModal(null));
    dom.cancelModal.addEventListener('click', closeModal);
    dom.incomeModal.addEventListener('click', (e) => {
      if (e.target === dom.incomeModal) closeModal();
    });

    // Frequency change
    dom.incomeFrequency.addEventListener('change', toggleCustomDays);

    // Income form submit
    dom.incomeForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const id = dom.incomeId.value;
      const name = dom.incomeName.value.trim();
      const amount = parseFloat(dom.incomeAmount.value) || 0;
      const frequencyType = dom.incomeFrequency.value;
      const customDays = frequencyType === 'custom' ? (parseInt(dom.incomeCustomDays.value) || 1) : null;
      const startDate = dom.incomeStartDate.value || null;

      if (!name || amount <= 0) return;

      if (id) {
        const src = state.incomeSources.find(s => s.id === id);
        if (src) {
          const prevAmount = src.amount;
          src.name = name;
          src.amount = amount;
          src.frequencyType = frequencyType;
          src.customDays = customDays;
          src.startDate = startDate;
          addLog('Income Edit', `Edited "${name}": ${formatCurrency(prevAmount)} → ${formatCurrency(amount)} (${frequencyType})`);
        }
      } else {
        state.incomeSources.push({
          id: generateId(),
          name,
          amount,
          frequencyType,
          customDays,
          startDate,
          isActive: true
        });
        addLog('Income Added', `Added "${name}": ${formatCurrency(amount)} (${frequencyType})`);
      }

      closeModal();
      renderAll();
    });

    // Income table delegation: toggle, edit, delete
    dom.incomeTableBody.addEventListener('click', (e) => {
      const editId = e.target.dataset.editId;
      const deleteId = e.target.dataset.deleteId;

      if (editId) {
        const src = state.incomeSources.find(s => s.id === editId);
        if (src) openModal(src);
      }

      if (deleteId) {
        const idx = state.incomeSources.findIndex(s => s.id === deleteId);
        if (idx !== -1) {
          const src = state.incomeSources[idx];
          addLog('Income Removed', `Removed "${src.name}": ${formatCurrency(src.amount)} (${src.frequencyType})`);
          state.incomeSources.splice(idx, 1);
          renderAll();
        }
      }
    });

    dom.incomeTableBody.addEventListener('change', (e) => {
      const toggleId = e.target.dataset.toggleId;
      if (toggleId) {
        const src = state.incomeSources.find(s => s.id === toggleId);
        if (src) {
          src.isActive = e.target.checked;
          addLog('Income Toggle', `"${src.name}" ${src.isActive ? 'activated' : 'deactivated'}`);
          renderAll();
        }
      }
    });

    // Calendar navigation
    dom.prevMonth.addEventListener('click', () => {
      calendarMonth--;
      if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
      renderCalendar();
    });

    dom.nextMonth.addEventListener('click', () => {
      calendarMonth++;
      if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
      renderCalendar();
    });

    // Keyboard: Escape closes modal
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });

    // Initial render
    renderAll();
  }

  // ===== BOOT =====
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
