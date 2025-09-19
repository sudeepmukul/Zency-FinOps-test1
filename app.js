// app.js

// This file handles all the frontend logic for the personal finance tracker.
// It connects to Firebase for data persistence and authentication.

// --- GLOBAL VARIABLES ---
const auth = firebase.auth();
const db = firebase.firestore();
let currentUser;
let state = {
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    netWorthSnapshots: []
};
let charts = {}; // To hold chart instances

// Default budget categories
const EXPENSE_CATEGORIES = ["Housing", "Utilities", "Groceries", "Transportation", "Insurance", "Healthcare", "Dining Out", "Entertainment", "Personal Care", "Debt Payments", "Subscriptions", "Other"];

// --- AUTHENTICATION ---
auth.onAuthStateChanged(user => {
    if (user) {
        currentUser = user;
        // User is signed in. Let's fetch their data.
        fetchData();
    } else {
        // No user is signed in. Redirect to login page.
        window.location.href = 'login.html';
    }
});

// --- DATA FETCHING & REAL-TIME LISTENERS ---
async function fetchData() {
    const userId = currentUser.uid;
    console.log(`Fetching data for user: ${userId}`);

    // Check if user is new, if so, seed with sample data
    const userDoc = await db.collection('users').doc(userId).get();
    if (!userDoc.exists) {
        console.log("New user detected. Seeding with sample data.");
        await seedSampleData(userId);
    }
    
    // Set up real-time listeners for all data collections
    const collections = {
        'transactions': 'date',
        'netWorthSnapshots': 'date',
        'accounts': 'name',
        'budgets': 'category',
        'goals': 'title'
    };
    
    for (const collectionName in collections) {
        const orderByField = collections[collectionName];
        db.collection('users').doc(userId).collection(collectionName)
          .orderBy(orderByField, 'asc')
          .onSnapshot(snapshot => {
              state[collectionName] = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
              if (collectionName === 'transactions') {
                  state.transactions.sort((a,b) => new Date(b.date) - new Date(a.date)); // Sort transactions descending
              }
              console.log(`Updated ${collectionName}:`, state[collectionName]);
              updateUI();
          }, error => {
              console.error(`Error fetching ${collectionName}: `, error);
          });
    }
}

// --- CORE LOGIC & DATA MANIPULATION ---

function calculateNetWorth() {
    let assets = 0;
    let liabilities = 0;
    state.accounts.forEach(account => {
        const balance = account.balance || 0;
        // Loan, Mortgage, and Credit Card are liabilities (represented as negative balances)
        if (['Loan', 'Mortgage', 'Credit Card'].includes(account.type)) {
            liabilities += Math.abs(balance);
        } else {
            assets += balance;
        }
    });
    return {
        netWorth: assets - liabilities,
        totalAssets: assets,
        totalLiabilities: liabilities
    };
}

async function takeNetWorthSnapshot() {
    if (!currentUser) return;
    const today = new Date().toISOString().slice(0, 10);
    const { netWorth } = calculateNetWorth();
    
    const snapshotsRef = db.collection('users').doc(currentUser.uid).collection('netWorthSnapshots');
    const existingSnapshotQuery = await snapshotsRef.where('date', '==', today).limit(1).get();

    if (existingSnapshotQuery.empty) {
        snapshotsRef.add({ date: today, netWorth });
    } else {
        const docId = existingSnapshotQuery.docs[0].id;
        snapshotsRef.doc(docId).update({ netWorth });
    }
}

async function updateAccountBalance(accountId, amountChange) {
    const accountRef = db.collection('users').doc(currentUser.uid).collection('accounts').doc(accountId);
    return db.runTransaction(transaction => {
        return transaction.get(accountRef).then(doc => {
            if (!doc.exists) throw "Account does not exist!";
            const newBalance = (doc.data().balance || 0) + amountChange;
            transaction.update(accountRef, { balance: newBalance });
        });
    });
}

// --- UI MANIPULATION & RENDERING ---

const elements = {
    netWorthDisplay: document.getElementById('netWorthDisplay'),
    totalAssets: document.getElementById('totalAssets'),
    totalLiabilities: document.getElementById('totalLiabilities'),
    addIncomeBtn: document.getElementById('addIncomeBtn'),
    addExpenseBtn: document.getElementById('addExpenseBtn'),
    addAccountBtn: document.getElementById('addAccountBtn'),
    addGoalBtn: document.getElementById('addGoalBtn'),
    incomeForm: document.getElementById('incomeForm'),
    expenseForm: document.getElementById('expenseForm'),
    accountForm: document.getElementById('accountForm'),
    goalForm: document.getElementById('goalForm'),
    transactionsList: document.getElementById('transactionsList'),
    accountsList: document.getElementById('accountsList'),
    budgetsList: document.getElementById('budgetsList'),
    goalsList: document.getElementById('goalsList'),
    helpBtn: document.getElementById('helpBtn'),
    helpModal: document.getElementById('helpModal'),
    manageBudgetsBtn: document.getElementById('manageBudgetsBtn'),
    manageBudgetsModal: document.getElementById('manageBudgetsModal'),
    budgetCategoriesList: document.getElementById('budgetCategoriesList'),
    saveBudgetsBtn: document.getElementById('saveBudgetsBtn'),
    cancelBtns: document.querySelectorAll('.cancel-btn'),
    modalCloseBtns: document.querySelectorAll('.modal-close-btn')
};

function formatCurrency(amount) {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount || 0);
}

function updateDashboard() {
    const { netWorth, totalAssets, totalLiabilities } = calculateNetWorth();
    elements.netWorthDisplay.textContent = formatCurrency(netWorth);
    elements.totalAssets.textContent = formatCurrency(totalAssets);
    elements.totalLiabilities.textContent = formatCurrency(totalLiabilities);
}

function renderTransactions() {
    elements.transactionsList.innerHTML = '';
    state.transactions.forEach(t => {
        const item = document.createElement('li');
        item.classList.add('transaction-item', t.type);
        const sign = t.type === 'income' ? '+' : '-';
        item.innerHTML = `
            <div>
                <h4>${t.description}</h4>
                <p>${t.date} | ${t.category}</p>
            </div>
            <div class="transaction-details">
                <span class="amount">${sign}${formatCurrency(t.amount)}</span>
                <button class="btn-delete" data-id="${t.id}" data-type="transactions" data-account-id="${t.accountId}" data-amount="${t.amount}" data-transaction-type="${t.type}">&times;</button>
            </div>
        `;
        elements.transactionsList.appendChild(item);
    });
}

function renderAccounts() {
    elements.accountsList.innerHTML = '';
    const incomeAccountSelect = document.getElementById('incomeAccount');
    const expenseAccountSelect = document.getElementById('expenseAccount');
    incomeAccountSelect.innerHTML = '<option value="">Select Account</option>';
    expenseAccountSelect.innerHTML = '<option value="">Select Account</option>';

    state.accounts.forEach(account => {
        const item = document.createElement('li');
        item.classList.add('account-item');
        item.innerHTML = `
            <div>
                <h4>${account.name} (${account.type})</h4>
            </div>
            <span>${formatCurrency(account.balance)}</span>
        `;
        elements.accountsList.appendChild(item);
        const option = document.createElement('option');
        option.value = account.id;
        option.textContent = `${account.name} (${formatCurrency(account.balance)})`;
        incomeAccountSelect.appendChild(option.cloneNode(true));
        expenseAccountSelect.appendChild(option);
    });
}

function renderBudgets() {
    elements.budgetsList.innerHTML = '';
    const thisMonth = new Date().getMonth();
    const currentMonthExpenses = state.transactions.filter(t => t.type === 'expense' && new Date(t.date).getUTCMonth() === thisMonth);
    const spendingByCategory = currentMonthExpenses.reduce((acc, expense) => {
        acc[expense.category] = (acc[expense.category] || 0) + expense.amount;
        return acc;
    }, {});

    state.budgets.forEach(budget => {
        const actual = spendingByCategory[budget.category] || 0;
        const percentage = budget.limit > 0 ? (actual / budget.limit) * 100 : 0;
        const item = document.createElement('div');
        item.classList.add('budget-item');
        let barColorClass = percentage >= 100 ? 'red' : (percentage >= 90 ? 'amber' : '');
        item.innerHTML = `
            <h4>${budget.category}</h4>
            <div class="progress-bar"><div class="progress-bar-fill ${barColorClass}" style="width: ${Math.min(100, percentage)}%;"></div></div>
            <div class="budget-info">
                <span>Spent: ${formatCurrency(actual)}</span>
                <span>Limit: ${formatCurrency(budget.limit)}</span>
            </div>
        `;
        elements.budgetsList.appendChild(item);
    });
}

function renderGoals() {
    elements.goalsList.innerHTML = '';
    state.goals.forEach(goal => {
        const progress = Math.min(100, (goal.currentSaved / goal.targetAmount) * 100);
        const item = document.createElement('div');
        item.classList.add('goal-item');
        item.innerHTML = `
            <h4>${goal.title}</h4>
            <div class="progress-bar"><div class="progress-bar-fill" style="width: ${progress}%;"></div></div>
            <div class="goal-details">
                <span>${formatCurrency(goal.currentSaved)} / ${formatCurrency(goal.targetAmount)}</span>
                <span>${progress.toFixed(0)}%</span>
            </div>
        `;
        elements.goalsList.appendChild(item);
    });
}

function updateUI() {
    if (!currentUser) return;
    updateDashboard();
    renderTransactions();
    renderAccounts();
    renderBudgets();
    renderGoals();
    updateCharts();
    takeNetWorthSnapshot();
}

// --- CHARTS (Chart.js) ---
function updateCharts() {
    const chartColors = { primary: '#1b10ef', accent: '#e3ee11', dark: '#000000', light: '#f0f0f0', red: '#ef4444' };
    const chartPalette = [chartColors.primary, chartColors.accent, chartColors.red, '#4e30ef', '#cdd410', '#3b82f6', '#f97316'];
    
    // Spending by Category Chart
    const thisMonth = new Date().getMonth();
    const currentMonthExpenses = state.transactions.filter(t => t.type === 'expense' && new Date(t.date).getUTCMonth() === thisMonth);
    const spendingByCategory = currentMonthExpenses.reduce((acc, e) => {
        acc[e.category] = (acc[e.category] || 0) + e.amount;
        return acc;
    }, {});
    if (charts.spendingChart) charts.spendingChart.destroy();
    charts.spendingChart = new Chart(document.getElementById('spendingByCategoryChart'), {
        type: 'doughnut', data: { labels: Object.keys(spendingByCategory), datasets: [{ data: Object.values(spendingByCategory), backgroundColor: chartPalette }] }, options: { responsive: true, plugins: { legend: { labels: { color: chartColors.light } } } }
    });

    // Budget vs. Actual Chart
    const budgetData = state.budgets.map(b => ({ category: b.category, limit: b.limit, actual: spendingByCategory[b.category] || 0 }));
    if (charts.budgetChart) charts.budgetChart.destroy();
    charts.budgetChart = new Chart(document.getElementById('budgetVsActualChart'), {
        type: 'bar', data: { labels: budgetData.map(b => b.category), datasets: [{ label: 'Budgeted', data: budgetData.map(b => b.limit), backgroundColor: chartColors.primary }, { label: 'Actual', data: budgetData.map(b => b.actual), backgroundColor: chartColors.accent }] }, options: { responsive: true, scales: { y: { beginAtZero: true, ticks: { color: chartColors.light } }, x: { ticks: { color: chartColors.light } } } }
    });

    // Net Worth Over Time Chart
    if (charts.netWorthChart) charts.netWorthChart.destroy();
    charts.netWorthChart = new Chart(document.getElementById('netWorthOverTimeChart'), {
        type: 'line', data: { labels: state.netWorthSnapshots.map(s => s.date), datasets: [{ label: 'Net Worth', data: state.netWorthSnapshots.map(s => s.netWorth), borderColor: chartColors.accent, fill: true }] }, options: { responsive: true, scales: { y: { ticks: { color: chartColors.light } }, x: { ticks: { color: chartColors.light } } } }
    });

    // Account Balances Chart
    const accountColors = state.accounts.map(a => a.balance >= 0 ? chartColors.primary : chartColors.red);
    if (charts.accountsChart) charts.accountsChart.destroy();
    charts.accountsChart = new Chart(document.getElementById('accountBalancesChart'), {
        type: 'bar', data: { labels: state.accounts.map(a => a.name), datasets: [{ label: 'Balance', data: state.accounts.map(a => a.balance), backgroundColor: accountColors }] }, options: { indexAxis: 'y', responsive: true, plugins: { legend: { display: false } }, scales: { y: { ticks: { color: chartColors.light } }, x: { ticks: { color: chartColors.light } } } }
    });
}

// --- EVENT LISTENERS ---
function showForm(formId) {
    document.querySelectorAll('.form-container form').forEach(form => form.classList.add('hidden-form'));
    const form = document.getElementById(formId);
    if (form) {
        form.classList.remove('hidden-form');
        const dateInput = form.querySelector('input[type="date"]');
        if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
    }
}
elements.addIncomeBtn.addEventListener('click', () => showForm('incomeForm'));
elements.addExpenseBtn.addEventListener('click', () => showForm('expenseForm'));
elements.addAccountBtn.addEventListener('click', () => showForm('accountForm'));
elements.addGoalBtn.addEventListener('click', () => showForm('goalForm'));
elements.cancelBtns.forEach(btn => btn.addEventListener('click', () => btn.closest('form').classList.add('hidden-form')));

// Handle Form Submissions
elements.incomeForm.addEventListener('submit', async e => {
    e.preventDefault();
    const amount = parseFloat(e.target.incomeAmount.value);
    const accountId = e.target.incomeAccount.value;
    const newIncome = { type: 'income', date: e.target.incomeDate.value, description: e.target.incomeSource.value, amount, category: e.target.incomeCategory.value, accountId };
    await db.collection('users').doc(currentUser.uid).collection('transactions').add(newIncome);
    await updateAccountBalance(accountId, amount);
    elements.incomeForm.reset(); showForm('');
});

elements.expenseForm.addEventListener('submit', async e => {
    e.preventDefault();
    const amount = parseFloat(e.target.expenseAmount.value);
    const accountId = e.target.expenseAccount.value;
    const newExpense = { type: 'expense', date: e.target.expenseDate.value, description: e.target.expenseVendor.value, amount, category: e.target.expenseCategory.value, accountId };
    await db.collection('users').doc(currentUser.uid).collection('transactions').add(newExpense);
    await updateAccountBalance(accountId, -amount);
    elements.expenseForm.reset(); showForm('');
});

elements.accountForm.addEventListener('submit', e => {
    e.preventDefault();
    const newAccount = { name: e.target.accountName.value, type: e.target.accountType.value, balance: parseFloat(e.target.accountBalance.value), date: new Date().toISOString().slice(0, 10) };
    db.collection('users').doc(currentUser.uid).collection('accounts').add(newAccount);
    elements.accountForm.reset(); showForm('');
});

elements.goalForm.addEventListener('submit', e => {
    e.preventDefault();
    const newGoal = { title: e.target.goalTitle.value, targetAmount: parseFloat(e.target.goalTargetAmount.value), currentSaved: parseFloat(e.target.goalCurrentSaved.value), deadline: e.target.goalDeadline.value, date: new Date().toISOString().slice(0, 10) };
    db.collection('users').doc(currentUser.uid).collection('goals').add(newGoal);
    elements.goalForm.reset(); showForm('');
});

// Handle Transaction Deletion
elements.transactionsList.addEventListener('click', async e => {
    if (e.target.classList.contains('btn-delete')) {
        const { id, type, accountId, amount, transactionType } = e.target.dataset;
        if (confirm("Are you sure you want to delete this transaction?")) {
            await db.collection('users').doc(currentUser.uid).collection(type).doc(id).delete();
            const amountChange = transactionType === 'income' ? -parseFloat(amount) : parseFloat(amount);
            await updateAccountBalance(accountId, amountChange);
        }
    }
});

// Modal Listeners
elements.helpBtn.addEventListener('click', () => elements.helpModal.classList.remove('hidden'));
elements.helpModal.addEventListener('click', e => { if (e.target.matches('.modal-overlay, .modal-close-btn')) elements.helpModal.classList.add('hidden'); });

elements.manageBudgetsBtn.addEventListener('click', () => {
    elements.budgetCategoriesList.innerHTML = '';
    EXPENSE_CATEGORIES.forEach(category => {
        const existingBudget = state.budgets.find(b => b.category === category);
        const limit = existingBudget ? existingBudget.limit : '';
        elements.budgetCategoriesList.innerHTML += `<div class="budget-category-input"><label for="budget-${category}">${category}</label><input type="number" id="budget-${category}" data-category="${category}" value="${limit}" step="1" placeholder="0.00"></div>`;
    });
    elements.manageBudgetsModal.classList.remove('hidden');
});

elements.saveBudgetsBtn.addEventListener('click', async () => {
    const batch = db.batch();
    state.budgets.forEach(budget => batch.delete(db.collection('users').doc(currentUser.uid).collection('budgets').doc(budget.id)));
    document.querySelectorAll('#budgetCategoriesList input').forEach(input => {
        const limit = parseFloat(input.value);
        if (!isNaN(limit) && limit > 0) {
            const newDoc = db.collection('users').doc(currentUser.uid).collection('budgets').doc();
            batch.set(newDoc, { category: input.dataset.category, limit: limit, date: new Date().toISOString().slice(0, 10) });
        }
    });
    await batch.commit();
    elements.manageBudgetsModal.classList.add('hidden');
});
elements.manageBudgetsModal.addEventListener('click', e => { if (e.target.matches('.modal-overlay, .modal-close-btn')) elements.manageBudgetsModal.classList.add('hidden'); });

// Logout
const logoutButton = document.createElement('li');
logoutButton.innerHTML = '<a href="#" id="logoutBtn">Logout</a>';
logoutButton.addEventListener('click', () => auth.signOut());
document.querySelector('.main-nav ul').appendChild(logoutButton);

// --- SAMPLE DATA FOR NEW USERS ---
async function seedSampleData(userId) {
    const batch = db.batch();
    const userRef = db.collection('users').doc(userId);
    batch.set(userRef, { createdAt: new Date() });

    const sampleAccounts = [
        { name: 'Checking', type: 'Checking', balance: 2500, date: '2025-09-01' },
        { name: 'Savings', type: 'Savings', balance: 8000, date: '2025-09-01' },
        { name: 'Credit Card', type: 'Credit Card', balance: -1200, date: '2025-09-01' }
    ];
    const accountRefs = {};
    sampleAccounts.forEach(acc => {
        const ref = userRef.collection('accounts').doc();
        accountRefs[acc.name] = ref.id;
        batch.set(ref, acc);
    });

    const sampleTransactions = [
        { type: 'income', date: '2025-09-01', description: 'Salary', amount: 3000, category: 'Active Income', accountId: accountRefs['Checking'] },
        { type: 'expense', date: '2025-09-04', description: 'Supermart', amount: 140, category: 'Groceries', accountId: accountRefs['Checking'] },
        { type: 'expense', date: '2025-09-05', description: 'Rent Co', amount: 800, category: 'Housing', accountId: accountRefs['Checking'] },
        { type: 'expense', date: '2025-09-07', description: 'Spotify', amount: 10, category: 'Subscriptions', accountId: accountRefs['Credit Card'] }
    ];
    sampleTransactions.forEach(t => batch.set(userRef.collection('transactions').doc(), t));

    const sampleBudgets = [
        { category: 'Groceries', limit: 300, date: '2025-09-01' },
        { category: 'Dining Out', limit: 150, date: '2025-09-01' },
    ];
    sampleBudgets.forEach(b => batch.set(userRef.collection('budgets').doc(), b));

    const sampleGoals = [{ title: 'Emergency Fund', targetAmount: 10000, currentSaved: 1500, deadline: '2026-06-01', date: '2025-09-01' }];
    sampleGoals.forEach(g => batch.set(userRef.collection('goals').doc(), g));
    
    await batch.commit();
}