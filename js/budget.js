/* ===== Budget Module ===== */
const Budget = (() => {
    let currentTrip = null;
    let editingExpenseIdx = null;
    let selectedCategory = null;

    const categoryColors = {
        transport: 'var(--bcat-transport)',
        accommodation: 'var(--bcat-accommodation)',
        food: 'var(--bcat-food)',
        activities: 'var(--bcat-activities)',
        shopping: 'var(--bcat-shopping)',
        other: 'var(--bcat-other)',
    };

    const categoryLabels = {
        transport: 'Transport',
        accommodation: 'Accommodation',
        food: 'Food & Drink',
        activities: 'Activities',
        shopping: 'Shopping',
        other: 'Other',
    };

    function init(trip) {
        currentTrip = trip;
        bindEvents();
        render();
    }

    function bindEvents() {
        document.getElementById('btnAddExpense').addEventListener('click', () => openExpenseModal(null));
        document.getElementById('btnSaveExpense').addEventListener('click', saveExpense);
        document.getElementById('budgetTotal').addEventListener('input', (e) => {
            currentTrip.budgetTotal = parseFloat(e.target.value) || 0;
            Storage.saveTrip(currentTrip);
            renderOverview();
        });
        document.getElementById('budgetCurrency').addEventListener('change', (e) => {
            currentTrip.budgetCurrency = e.target.value;
            Storage.saveTrip(currentTrip);
            render();
            App.updateStats();
        });
    }

    function openExpenseModal(idx) {
        editingExpenseIdx = idx;
        const modal = document.getElementById('expenseModal');

        if (idx !== null && idx !== undefined) {
            const exp = currentTrip.expenses[idx];
            document.getElementById('expenseDescription').value = exp.description || '';
            document.getElementById('expenseAmount').value = exp.amount || '';
            document.getElementById('expenseCurrency').value = exp.currency || currentTrip.budgetCurrency;
            document.getElementById('expenseCategory').value = exp.category || 'other';
            document.getElementById('expenseDate').value = exp.date || '';
            document.getElementById('expenseNotes').value = exp.notes || '';
        } else {
            document.getElementById('expenseDescription').value = '';
            document.getElementById('expenseAmount').value = '';
            document.getElementById('expenseCurrency').value = currentTrip.budgetCurrency;
            document.getElementById('expenseCategory').value = 'food';
            document.getElementById('expenseDate').value = new Date().toISOString().split('T')[0];
            document.getElementById('expenseNotes').value = '';
        }
        modal.classList.add('open');
    }

    function saveExpense() {
        const description = document.getElementById('expenseDescription').value.trim();
        const amount = parseFloat(document.getElementById('expenseAmount').value);
        if (!description || !amount) {
            document.getElementById('expenseDescription').focus();
            return;
        }

        const expense = {
            id: editingExpenseIdx !== null ? currentTrip.expenses[editingExpenseIdx].id : Storage.generateId(),
            description,
            amount,
            currency: document.getElementById('expenseCurrency').value,
            category: document.getElementById('expenseCategory').value,
            date: document.getElementById('expenseDate').value,
            notes: document.getElementById('expenseNotes').value,
        };

        if (editingExpenseIdx !== null) {
            currentTrip.expenses[editingExpenseIdx] = expense;
        } else {
            currentTrip.expenses.push(expense);
        }

        Storage.saveTrip(currentTrip);
        document.getElementById('expenseModal').classList.remove('open');
        editingExpenseIdx = null;
        render();
        App.updateStats();
    }

    function deleteExpense(idx) {
        if (!confirm('Delete this expense?')) return;
        currentTrip.expenses.splice(idx, 1);
        Storage.saveTrip(currentTrip);
        render();
        App.updateStats();
    }

    function getTotalSpent() {
        return getExpenseTotal() + getReservationTotal() + getActivityTotal();
    }

    function getExpenseTotal() {
        return currentTrip.expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    }

    function getReservationTotal() {
        return (currentTrip.reservations || []).reduce((sum, r) => sum + (r.cost || 0), 0);
    }

    function getActivityTotal() {
        return (currentTrip.days || []).reduce((daySum, day) =>
            daySum + day.activities.reduce((actSum, act) =>
                actSum + (act.excludeFromBudget ? 0 : (act.cost || 0)), 0), 0);
    }

    function getCategoryTotals() {
        const totals = {};

        // Manual expenses
        currentTrip.expenses.forEach(e => {
            const cat = e.category || 'other';
            totals[cat] = (totals[cat] || 0) + (e.amount || 0);
        });

        // Reservation costs — map to budget categories
        const resCatMap = { flight: 'transport', train: 'transport', bus: 'transport', rental: 'transport', hotel: 'accommodation', other: 'other' };
        (currentTrip.reservations || []).forEach(r => {
            if (r.cost) {
                const cat = resCatMap[r.type] || 'other';
                totals[cat] = (totals[cat] || 0) + r.cost;
            }
        });

        // Activity costs — map to budget categories (skip excluded)
        const actCatMap = { food: 'food', sightseeing: 'activities', activity: 'activities', transport: 'transport', lodging: 'accommodation', shopping: 'shopping', other: 'other' };
        (currentTrip.days || []).forEach(day => {
            day.activities.forEach(act => {
                if (act.cost && !act.excludeFromBudget) {
                    const cat = actCatMap[act.category] || 'other';
                    totals[cat] = (totals[cat] || 0) + act.cost;
                }
            });
        });

        return totals;
    }

    function getCurrencySymbol(code) {
        const symbols = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', SEK: 'kr ', NOK: 'kr ', DKK: 'kr ', CHF: 'Fr ', CAD: '$', AUD: '$', THB: '฿' };
        return symbols[code] || code + ' ';
    }

    function renderOverview() {
        const total = currentTrip.budgetTotal || 0;
        const spent = getTotalSpent();
        const remaining = total - spent;
        const sym = getCurrencySymbol(currentTrip.budgetCurrency);

        const remainEl = document.getElementById('budgetRemaining');
        remainEl.textContent = `${sym}${remaining.toFixed(remaining % 1 === 0 ? 0 : 2)}`;
        remainEl.classList.toggle('over-budget', remaining < 0);

        const bar = document.getElementById('budgetBar');
        const pct = total > 0 ? Math.min((spent / total) * 100, 100) : 0;
        bar.style.width = pct + '%';
        bar.classList.toggle('over-budget', spent > total && total > 0);

        // Render cost breakdown by source
        const expTotal = getExpenseTotal();
        const resTotal = getReservationTotal();
        const actTotal = getActivityTotal();
        const breakdownEl = document.getElementById('budgetBreakdown');
        if (breakdownEl) {
            const fmt = (v) => `${sym}${v.toFixed(v % 1 === 0 ? 0 : 2)}`;
            breakdownEl.innerHTML = `
                <div class="budget-breakdown-item"><span>Manual expenses</span><span>${fmt(expTotal)}</span></div>
                ${resTotal > 0 ? `<div class="budget-breakdown-item"><span>Reservations</span><span>${fmt(resTotal)}</span></div>` : ''}
                ${actTotal > 0 ? `<div class="budget-breakdown-item"><span>Activity costs</span><span>${fmt(actTotal)}</span></div>` : ''}
                <div class="budget-breakdown-item total"><span>Total spent</span><span>${fmt(spent)}</span></div>
            `;
        }
    }

    function formatDetailMoney(value) {
        const code = currentTrip.budgetCurrency || 'USD';
        const number = Number(value) || 0;
        return new Intl.NumberFormat('ko-KR', {
            style: 'currency', currency: code,
            maximumFractionDigits: code === 'KRW' ? 0 : 2
        }).format(number);
    }

    function getCategoryDetails(category) {
        const rows = [];
        const reservationCategories = { flight: 'transport', train: 'transport', bus: 'transport', rental: 'transport', hotel: 'accommodation', other: 'other' };
        const activityCategories = { food: 'food', sightseeing: 'activities', activity: 'activities', transport: 'transport', lodging: 'accommodation', shopping: 'shopping', other: 'other' };
        (currentTrip.reservations || []).forEach(r => {
            if ((reservationCategories[r.type] || 'other') !== category) return;
            let dates = r.date || '';
            if (r.type === 'hotel' && r.checkIn && r.checkOut) {
                const nights = Math.round((Date.parse(r.checkOut + 'T00:00:00Z') - Date.parse(r.checkIn + 'T00:00:00Z')) / 86400000);
                dates = r.checkIn + ' → ' + r.checkOut + (nights > 0 ? ' · ' + nights + '박' : '');
            }
            rows.push({ title: r.title, date: dates, amount: r.cost || 0,
                note: r.notes || '', source: '예약', unentered: !r.cost, estimate: !!r.costIsEstimate });
        });
        (currentTrip.expenses || []).forEach(e => {
            if ((e.category || 'other') === category) rows.push({
                title: e.description, date: e.date || '', amount: e.amount || 0,
                note: e.notes || '', source: '직접 입력', currency: e.currency
            });
        });
        (currentTrip.days || []).forEach(day => {
            (day.activities || []).forEach(a => {
                if (a.excludeFromBudget || !a.cost || (activityCategories[a.category] || 'other') !== category) return;
                rows.push({ title: a.title, date: day.date, amount: a.cost,
                    note: a.description || '', source: '일정' });
            });
        });
        return rows.sort((a, b) => a.date.localeCompare(b.date));
    }

    function selectCategory(category) {
        selectedCategory = selectedCategory === category ? null : category;
        renderChart();
        renderExpenses();
    }

    function renderChart() {
        const container = document.getElementById('budgetChart');
        const totals = getCategoryTotals();
        const maxAmount = Math.max(...Object.values(totals), 1);
        const labels = { transport: '교통', accommodation: '숙박', food: '음식 및 음료', activities: '활동', shopping: '쇼핑', other: '기타' };
        const addButton = document.getElementById('btnAddExpense');
        if (addButton) {
            let toolbar = document.getElementById('budgetCategoryToolbar');
            if (!toolbar) {
                toolbar = document.createElement('div');
                toolbar.id = 'budgetCategoryToolbar';
                toolbar.style.cssText = 'display:flex;justify-content:flex-end;margin:0 0 12px;';
                container.parentNode.insertBefore(toolbar, container);
            }
            toolbar.appendChild(addButton);
        }
        container.innerHTML = Object.keys(categoryLabels).map(cat => {
            const amount = totals[cat] || 0;
            const pct = amount / maxAmount * 100;
            const active = selectedCategory === cat;
            return '<button type="button" class="budget-chart-item" aria-pressed="' + active + '" onclick="Budget.selectCategory(\'' + cat + '\')" style="text-align:left;font:inherit;color:inherit;cursor:pointer;min-width:0;' + (active ? 'outline:2px solid var(--accent,#cf8649);' : '') + '">'
                + '<div class="budget-chart-item-header"><span class="budget-chart-item-label">' + labels[cat] + (active ? ' ▴' : ' ▾') + '</span>'
                + '<span class="budget-chart-item-amount">' + formatDetailMoney(amount) + '</span></div>'
                + '<div class="budget-chart-bar"><div class="budget-chart-bar-fill" style="width:' + pct + '%;background:' + categoryColors[cat] + '"></div></div></button>';
        }).join('');
    }

    function renderSelectedCategory(container) {
        const rows = getCategoryDetails(selectedCategory);
        const labels = { transport: '교통', accommodation: '숙박', food: '음식 및 음료', activities: '활동', shopping: '쇼핑', other: '기타' };
        const total = getCategoryTotals()[selectedCategory] || 0;
        container.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px"><h4 style="margin:0">' + labels[selectedCategory] + ' 상세 · ' + rows.length + '건 · ' + formatDetailMoney(total) + '</h4><button class="btn btn-small" onclick="Budget.selectCategory(\'' + selectedCategory + '\')">전체 비용 보기</button></div>'
            + (rows.length ? rows.map(row => {
                const money = row.unentered ? '금액 미입력' : formatDetailMoney(row.amount) + (row.estimate ? ' (추정)' : '');
                return '<article class="expense-item" style="display:block;padding:16px;margin-bottom:12px;overflow-wrap:anywhere">'
                    + '<div style="display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap"><strong>' + escapeHtml(row.title || '이름 없음') + '</strong><strong>' + escapeHtml(money) + '</strong></div>'
                    + '<p style="margin:8px 0;font-size:0.9rem">' + escapeHtml(row.date) + ' · ' + row.source + '</p>'
                    + (row.note ? '<div style="font-size:0.9rem;line-height:1.7;white-space:pre-wrap">' + escapeHtml(row.note) + '</div>' : '')
                    + '</article>';
            }).join('') : '<p>아직 등록된 내역이 없습니다.</p>');
    }

    function renderExpenses() {
        const container = document.getElementById('expensesList');
        if (selectedCategory) { renderSelectedCategory(container); return; }
        if (currentTrip.expenses.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="fa-solid fa-receipt"></i>
                    <p>No expenses tracked yet.</p>

                </div>
            `;
            return;
        }

        // Sort by date descending
        const sorted = currentTrip.expenses
            .map((e, idx) => ({ ...e, _idx: idx }))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

        const sym = getCurrencySymbol(currentTrip.budgetCurrency);
        container.innerHTML = sorted.map(exp => {
            const expSym = getCurrencySymbol(exp.currency || currentTrip.budgetCurrency);
            return `
                <div class="expense-item">
                    <div class="expense-cat-dot ${exp.category}"></div>
                    <div class="expense-info">
                        <h4>${escapeHtml(exp.description)}</h4>
                        <div class="expense-info-meta">
                            ${exp.date || ''} ${exp.notes ? '· ' + escapeHtml(exp.notes) : ''}
                        </div>
                    </div>
                    <div class="expense-amount">${expSym}${exp.amount.toFixed(exp.amount % 1 === 0 ? 0 : 2)}</div>
                    <div class="expense-actions">
                        <button onclick="Budget.openExpenseModal(${exp._idx})" title="Edit"><i class="fa-solid fa-pen"></i></button>
                        <button onclick="Budget.deleteExpense(${exp._idx})" title="Delete"><i class="fa-solid fa-trash"></i></button>
                    </div>
                </div>
            `;
        }).join('');
    }

    function render() {
        document.getElementById('budgetTotal').value = currentTrip.budgetTotal || '';
        document.getElementById('budgetCurrency').value = currentTrip.budgetCurrency || 'USD';
        renderOverview();
        renderChart();
        renderExpenses();
    }

    function escapeHtml(str) {
        if (!str) return '';
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML.replace(/'/g, '&#39;');
    }

    function update(trip) {
        if (currentTrip && currentTrip.id !== trip.id) selectedCategory = null;
        currentTrip = trip;
        render();
    }

    return {
        init,
        update,
        render,
        openExpenseModal,
        saveExpense,
        deleteExpense,
        getTotalSpent,
        getExpenseTotal,
        getReservationTotal,
        getActivityTotal,
        getCurrencySymbol,
        selectCategory,
    };
})();


