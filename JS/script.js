// Bases de Datos
let state = {
    transactions: JSON.parse(localStorage.getItem('finances_db')) || [],
    debts: JSON.parse(localStorage.getItem('debts_db')) || []
};

const financeForm = document.getElementById('financeForm');
const categorySelect = document.getElementById('category');
const methodSelect = document.getElementById('method');
const debtTargetGroup = document.getElementById('debtTargetGroup');
const debtTargetSelect = document.getElementById('debtTarget');

const monthInput = document.getElementById('globalMonthFilter');
const periodInput = document.getElementById('globalPeriodFilter');

// Lógica UI: Pago de Deuda
categorySelect.addEventListener('change', () => {
    if (categorySelect.value === 'Pago Deuda') {
        debtTargetGroup.style.display = 'block';
        debtTargetSelect.required = true;
    } else {
        debtTargetGroup.style.display = 'none';
        debtTargetSelect.required = false;
    }
});

// --- DEUDAS ---
document.getElementById('debtForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const newDebt = {
        id: "id_" + Date.now(),
        name: document.getElementById('debtName').value,
        type: document.getElementById('debtType').value,
        current: parseFloat(document.getElementById('debtCurrent').value),
        limit: parseFloat(document.getElementById('debtLimit').value) || 0
    };
    state.debts.push(newDebt);
    updateDebtDB();
    e.target.reset();
    renderApp();
});

function updateDebtDB() {
    localStorage.setItem('debts_db', JSON.stringify(state.debts));
}

function deleteDebt(id) {
    state.debts = state.debts.filter(d => d.id !== id);
    updateDebtDB();
    renderApp();
}

// --- TRANSACCIONES ---
financeForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const type = document.getElementById('type').value;
    const category = categorySelect.value;
    const method = methodSelect.value;
    const amount = parseFloat(document.getElementById('amount').value);
    
    const record = {
        id: Date.now(),
        date: new Date().toISOString(),
        type, category, method, amount
    };

    if (category === 'Pago Deuda') {
        const selectedDebt = state.debts.find(d => d.id === debtTargetSelect.value);
        if (selectedDebt) {
            selectedDebt.current -= amount;
        }
    } else {
        const targetDebt = state.debts.find(d => d.name === method);
        if (targetDebt) {
            if (type === 'gasto') {
                if (targetDebt.type === 'tarjeta') targetDebt.current += amount;
            } else {
                targetDebt.current -= amount;
            }
        }
    }

    state.transactions.push(record);
    localStorage.setItem('finances_db', JSON.stringify(state.transactions));
    updateDebtDB();
    renderApp();
    financeForm.reset();
    debtTargetGroup.style.display = 'none';
});

// --- RENDERIZADO Y LOGICA DE BALANCES ---
function getFilteredData() {
    let data = state.transactions;
    const now = new Date();
    const targetMonth = monthInput.value || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    data = data.filter(t => t.date.startsWith(targetMonth));
    if (periodInput.value !== 'full') {
        data = data.filter(t => {
            const d = new Date(t.date).getDate();
            return periodInput.value === 'q1' ? d <= 15 : d > 15;
        });
    }
    return data;
}

function renderApp() {
    const filtered = getFilteredData();
    
    // Selectores
    const prevMethod = methodSelect.value;
    methodSelect.innerHTML = '<option value="Efectivo">Efectivo</option><option value="Débito">Débito</option>';
    debtTargetSelect.innerHTML = '<option value="">-- Seleccionar Deuda --</option>';
    state.debts.forEach(d => {
        methodSelect.innerHTML += `<option value="${d.name}">${d.name}</option>`;
        debtTargetSelect.innerHTML += `<option value="${d.id}">${d.name}</option>`;
    });
    methodSelect.value = prevMethod || "Efectivo";

    // Reportes de Cabecera
    const totalGasto = filtered.filter(t => t.type === 'gasto').reduce((acc, t) => acc + t.amount, 0);
    const ingresosCash = filtered.filter(t => t.type === 'ingreso' && (t.category === 'Salario' || t.category === 'Ingreso Extra') && (t.method === 'Efectivo' || t.method === 'Débito')).reduce((acc, t) => acc + t.amount, 0);
    const gastosCash = filtered.filter(t => t.type === 'gasto' && (t.method === 'Efectivo' || t.method === 'Débito')).reduce((acc, t) => acc + t.amount, 0);

    document.getElementById('monthTotal').textContent = `$${totalGasto.toFixed(2)}`;
    const balanceGlobalNeto = ingresosCash - gastosCash;
    document.getElementById('fortnightTotal').textContent = `$${balanceGlobalNeto.toFixed(2)}`;
    document.getElementById('fortnightTotal').style.color = balanceGlobalNeto >= 0 ? 'var(--color-success)' : 'var(--color-danger)';

    // Tabla Deudas
    document.getElementById('debtTableBody').innerHTML = state.debts.map(d => `
        <tr>
            <td><strong>${d.name}</strong></td>
            <td>${d.type === 'tarjeta' ? '💳 TC' : '🏦 Fijo'}</td>
            <td style="color:var(--color-danger)">$${d.current.toFixed(2)}</td>
            <td>${d.type === 'tarjeta' ? '$'+(d.limit - d.current).toFixed(2) : 'N/A'}</td>
            <td><button class="button button--danger" onclick="deleteDebt('${d.id}')">X</button></td>
        </tr>
    `).join('');

    // Tabla Métodos
    const methodMap = {};
    filtered.filter(t => t.type === 'gasto').forEach(t => {
        methodMap[t.method] = (methodMap[t.method] || 0) + t.amount;
    });
    document.querySelector('#methodTable tbody').innerHTML = Object.entries(methodMap).map(([m, v]) => `
        <tr><td>${m}</td><td>$${v.toFixed(2)}</td></tr>
    `).join('');

    // --- LÓGICA DE HISTORIAL CON SALDO ANTES/DESPUÉS ---
    let runningBalance = 0;
    // Ordenamos todas las transacciones por fecha para calcular el acumulado correctamente
    const historyRows = state.transactions
        .sort((a, b) => new Date(a.date) - new Date(b.date))
        .map(t => {
            const isRelevant = (t.method === 'Efectivo' || t.method === 'Débito');
            const isIncome = t.type === 'ingreso' && (t.category === 'Salario' || t.category === 'Ingreso Extra');
            
            const before = runningBalance;
            
            // Si es ingreso relevante suma, si es cualquier gasto de efectivo/débito resta
            if (isRelevant) {
                if (t.type === 'ingreso' && isIncome) runningBalance += t.amount;
                if (t.type === 'gasto') runningBalance -= t.amount;
            }

            const after = runningBalance;

            return { ...t, before, after };
        });

    // Filtrar solo los del periodo actual para la vista
    const currentPeriodIds = filtered.map(f => f.id);
    const viewRows = historyRows.filter(h => currentPeriodIds.includes(h.id)).reverse();

    document.querySelector('#historyTable tbody').innerHTML = viewRows.map(t => {
        let tagClass = 'tag--debt';
        if(t.method === 'Efectivo') tagClass = 'tag--cash';
        if(t.method === 'Débito') tagClass = 'tag--debit';

        return `
        <tr>
            <td>${new Date(t.date).toLocaleDateString()}</td>
            <td>${t.category}</td>
            <td><span class="tag ${tagClass}">${t.method}</span></td>
            <td class="val-prev">$${t.before.toFixed(2)}</td>
            <td class="val-post">$${t.after.toFixed(2)}</td>
            <td style="color: ${t.type === 'gasto' ? 'var(--color-danger)' : 'var(--color-success)'}; font-weight:bold;">
                ${t.type === 'gasto' ? '-' : '+'}$${t.amount.toFixed(2)}
            </td>
        </tr>
    `}).join('');
}

function downloadJSON(key) {
    const blob = new Blob([localStorage.getItem(key)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${key}.json`;
    a.click();
}

[monthInput, periodInput].forEach(el => el.addEventListener('change', renderApp));
document.getElementById('clearFilter').addEventListener('click', () => { monthInput.value = ''; periodInput.value = 'full'; renderApp(); });

renderApp();