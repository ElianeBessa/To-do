import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js';

// ============================================================================
// Configuração do Firebase
// Substitua os valores abaixo pelas credenciais do seu projeto no Firebase
// Console (Configurações do Projeto > Seus aplicativos > SDK de configuração).
// ============================================================================
const firebaseConfig = {
  apiKey: 'AIzaSyD6Cdms4mB7vZe2Mqcc3uJWyFLlyflPhnc',
  authDomain: 'to-do-404bf.firebaseapp.com',
  projectId: 'to-do-404bf',
  storageBucket: 'to-do-404bf.firebasestorage.app',
  messagingSenderId: '391079644305',
  appId: '1:391079644305:web:0fe7e19e1528f0ec9a8330',
};

// Inicialização do Firebase, Authentication e Cloud Firestore
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const tasksCollection = collection(db, 'tasks');

let currentUser = null;
let unsubscribeTasks = null;

const PRIORITY_LABELS = {
    high: 'Alta',
    medium: 'Média',
    low: 'Baixa',
  };

  const PRIORITY_WEIGHT = {
    high: 3,
    medium: 2,
    low: 1,
  };

  const FILTER_TITLES = {
    all: 'Todas as tarefas',
    today: 'Para hoje',
    pending: 'Tarefas pendentes',
    completed: 'Tarefas concluídas',
  };

  // State
  let tasks = [];
  let activeFilter = 'all';
  let searchQuery = '';
  let priorityFilter = 'all';
  let sortBy = 'default';
  let editingTaskId = null;

  // DOM Elements
  const currentDateText = document.getElementById('currentDateText');
  const totalCountEl = document.getElementById('totalCount');
  const pendingCountEl = document.getElementById('pendingCount');
  const completedCountEl = document.getElementById('completedCount');

  const badgeAllEl = document.getElementById('badgeAll');
  const badgeTodayEl = document.getElementById('badgeToday');
  const badgePendingEl = document.getElementById('badgePending');
  const badgeCompletedEl = document.getElementById('badgeCompleted');

  const panelTitleEl = document.getElementById('panelTitle');
  const taskListEl = document.getElementById('taskList');
  const emptyStateEl = document.getElementById('emptyState');
  const emptyTitleEl = document.getElementById('emptyTitle');
  const emptyDescriptionEl = document.getElementById('emptyDescription');
  const emptyAddBtn = document.getElementById('emptyAddBtn');

  const searchInput = document.getElementById('searchInput');
  const priorityFilterEl = document.getElementById('priorityFilter');
  const sortSelectEl = document.getElementById('sortSelect');

  const navButtons = document.querySelectorAll('[data-filter]');

  // Modal Elements
  const modalOverlay = document.getElementById('taskModalOverlay');
  const modalTitleEl = document.getElementById('modalTitle');
  const modalSubtitleEl = document.getElementById('modalSubtitle');
  const taskForm = document.getElementById('taskForm');
  const taskNameInput = document.getElementById('taskNameInput');
  const taskDateInput = document.getElementById('taskDateInput');
  const taskPriorityInput = document.getElementById('taskPriorityInput');
  const priorityPills = document.querySelectorAll('.priority-pill');

  const openModalBtn = document.getElementById('openModalBtn');
  const mobileAddBtn = document.getElementById('mobileAddBtn');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelModalBtn = document.getElementById('cancelModalBtn');

  // Helpers
  function getTodayISO() {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function formatDisplayDate(isoDate) {
    if (!isoDate) return '';
    const [year, month, day] = isoDate.split('-');
    return `${day}/${month}/${year}`;
  }

  function formatHeaderDate() {
    const formatted = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(new Date());
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }

  // Filtering & Sorting
  function getVisibleTasks() {
    const today = getTodayISO();
    const query = searchQuery.trim().toLowerCase();

    const filtered = tasks.filter((task) => {
      if (activeFilter === 'today' && task.date !== today) return false;
      if (activeFilter === 'pending' && task.completed) return false;
      if (activeFilter === 'completed' && !task.completed) return false;

      if (priorityFilter !== 'all' && task.priority !== priorityFilter) return false;
      if (query && !task.name.toLowerCase().includes(query)) return false;

      return true;
    });

    const sorted = [...filtered];
    switch (sortBy) {
      case 'date-asc':
        sorted.sort((a, b) => a.date.localeCompare(b.date));
        break;
      case 'date-desc':
        sorted.sort((a, b) => b.date.localeCompare(a.date));
        break;
      case 'priority-desc':
        sorted.sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority]);
        break;
      case 'priority-asc':
        sorted.sort((a, b) => PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority]);
        break;
      case 'name-asc':
        sorted.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
        break;
      default:
        sorted.sort((a, b) => Number(a.completed) - Number(b.completed));
        break;
    }

    return sorted;
  }

  // Rendering
  function updateIndicators() {
    const today = getTodayISO();
    const total = tasks.length;
    const completed = tasks.filter((t) => t.completed).length;
    const pending = total - completed;
    const todayCount = tasks.filter((t) => t.date === today).length;

    totalCountEl.textContent = total;
    pendingCountEl.textContent = pending;
    completedCountEl.textContent = completed;

    badgeAllEl.textContent = total;
    badgeTodayEl.textContent = todayCount;
    badgePendingEl.textContent = pending;
    badgeCompletedEl.textContent = completed;
  }

  function renderTasks() {
    updateIndicators();
    panelTitleEl.textContent = FILTER_TITLES[activeFilter] || 'Todas as tarefas';

    const visibleTasks = getVisibleTasks();
    taskListEl.innerHTML = '';

    if (visibleTasks.length === 0) {
      emptyStateEl.classList.remove('hidden');
      const hasAnyTasks = tasks.length > 0;
      if (hasAnyTasks) {
        emptyTitleEl.textContent = 'Nenhuma tarefa encontrada';
        emptyDescriptionEl.textContent =
          'Tente ajustar os filtros ou a busca para encontrar o que procura.';
        emptyAddBtn.classList.add('hidden');
      } else {
        emptyTitleEl.textContent = 'Sua lista está vazia';
        emptyDescriptionEl.textContent =
          'Você ainda não possui tarefas cadastradas. Clique no botão abaixo para criar sua primeira tarefa com data e prioridade.';
        emptyAddBtn.classList.remove('hidden');
      }
      return;
    }

    emptyStateEl.classList.add('hidden');

    visibleTasks.forEach((task) => {
      const li = document.createElement('li');
      li.className = `task-item${task.completed ? ' completed' : ''}`;

      const left = document.createElement('div');
      left.className = 'task-left';

      const checkbox = document.createElement('button');
      checkbox.type = 'button';
      checkbox.className = `task-checkbox${task.completed ? ' checked' : ''}`;
      checkbox.setAttribute(
        'aria-label',
        task.completed ? 'Marcar como pendente' : 'Marcar como concluída'
      );
      if (task.completed) {
        checkbox.innerHTML =
          '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
      }
      checkbox.addEventListener('click', () => toggleTask(task.id));

      const info = document.createElement('div');
      info.className = 'task-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'task-name';
      nameEl.textContent = task.name;

      const metaEl = document.createElement('div');
      metaEl.className = 'task-meta';
      metaEl.innerHTML = `
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
          <line x1="16" y1="2" x2="16" y2="6"/>
          <line x1="8" y1="2" x2="8" y2="6"/>
          <line x1="3" y1="10" x2="21" y2="10"/>
        </svg>
        <span>${formatDisplayDate(task.date)}</span>
      `;

      info.append(nameEl, metaEl);
      left.append(checkbox, info);

      const right = document.createElement('div');
      right.className = 'task-right';

      const priorityBadge = document.createElement('span');
      priorityBadge.className = `priority-badge priority-${task.priority}`;
      priorityBadge.textContent = PRIORITY_LABELS[task.priority] || 'Média';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'icon-btn';
      editBtn.setAttribute('aria-label', 'Editar tarefa');
      editBtn.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>';
      editBtn.addEventListener('click', () => openModal(task));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'icon-btn delete';
      deleteBtn.setAttribute('aria-label', 'Excluir tarefa');
      deleteBtn.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
      deleteBtn.addEventListener('click', () => deleteTask(task.id));

      right.append(priorityBadge, editBtn, deleteBtn);
      li.append(left, right);
      taskListEl.appendChild(li);
    });
  }

  // Task Actions
  async function toggleTask(id) {
    const target = tasks.find((task) => task.id === id);
    if (!target) return;
    try {
      await updateDoc(doc(db, 'tasks', id), {
        completed: !target.completed,
      });
    } catch (error) {
      console.error('Erro ao atualizar status da tarefa:', error);
    }
  }

  async function deleteTask(id) {
    try {
      await deleteDoc(doc(db, 'tasks', id));
    } catch (error) {
      console.error('Erro ao excluir tarefa:', error);
    }
  }

  // Modal Controls
  function syncPriorityPills(priority) {
    priorityPills.forEach((pill) => {
      pill.classList.toggle('active', pill.dataset.priority === priority);
    });
  }

  function openModal(task = null) {
    editingTaskId = task ? task.id : null;
    if (task) {
      modalTitleEl.textContent = 'Editar tarefa';
      modalSubtitleEl.textContent = 'Atualize os detalhes da sua tarefa.';
      taskNameInput.value = task.name;
      taskDateInput.value = task.date;
      taskPriorityInput.value = task.priority;
      syncPriorityPills(task.priority);
    } else {
      modalTitleEl.textContent = 'Nova tarefa';
      modalSubtitleEl.textContent =
        'Preencha os campos abaixo para adicionar uma tarefa à sua lista.';
      taskForm.reset();
      taskDateInput.value = getTodayISO();
      taskPriorityInput.value = 'medium';
      syncPriorityPills('medium');
    }

    modalOverlay.classList.remove('hidden');
    taskNameInput.focus();
  }

  function closeModal() {
    modalOverlay.classList.add('hidden');
    editingTaskId = null;
  }

  // Event Listeners
  openModalBtn.addEventListener('click', () => openModal());
  mobileAddBtn.addEventListener('click', () => openModal());
  emptyAddBtn.addEventListener('click', () => openModal());
  closeModalBtn.addEventListener('click', closeModal);
  cancelModalBtn.addEventListener('click', closeModal);

  modalOverlay.addEventListener('click', (event) => {
    if (event.target === modalOverlay) closeModal();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !modalOverlay.classList.contains('hidden')) {
      closeModal();
    }
  });

  taskPriorityInput.addEventListener('change', (event) => {
    syncPriorityPills(event.target.value);
  });

  priorityPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const priority = pill.dataset.priority;
      taskPriorityInput.value = priority;
      syncPriorityPills(priority);
    });
  });

  taskForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = taskNameInput.value.trim();
    const date = taskDateInput.value || getTodayISO();
    const priority = taskPriorityInput.value;

    if (!name) return;

    const isEditing = Boolean(editingTaskId);
    const targetId = editingTaskId;
    closeModal();

    try {
      if (!currentUser) return;

      if (isEditing) {
        await updateDoc(doc(db, 'tasks', targetId), {
          name,
          date,
          priority,
        });
      } else {
        await addDoc(tasksCollection, {
          name,
          date,
          priority,
          completed: false,
          userId: currentUser.uid,
          createdAt: serverTimestamp(),
        });
      }
    } catch (error) {
      console.error('Erro ao salvar tarefa:', error);
    }
  });

  navButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeFilter = btn.dataset.filter;
      navButtons.forEach((b) => {
        b.classList.toggle('active', b.dataset.filter === activeFilter);
      });
      renderTasks();
    });
  });

  searchInput.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    renderTasks();
  });

  priorityFilterEl.addEventListener('change', (event) => {
    priorityFilter = event.target.value;
    renderTasks();
  });

  sortSelectEl.addEventListener('change', (event) => {
    sortBy = event.target.value;
    renderTasks();
  });

  // Auth Elements & Logic
  const authScreen = document.getElementById('authScreen');
  const appShell = document.getElementById('appShell');
  const authFeedback = document.getElementById('authFeedback');
  const userEmailDisplay = document.getElementById('userEmailDisplay');
  const logoutBtn = document.getElementById('logoutBtn');

  const loginForm = document.getElementById('loginForm');
  const loginEmailInput = document.getElementById('loginEmail');
  const loginPasswordInput = document.getElementById('loginPassword');
  const loginSubmitBtn = document.getElementById('loginSubmitBtn');

  const registerForm = document.getElementById('registerForm');
  const registerEmailInput = document.getElementById('registerEmail');
  const registerPasswordInput = document.getElementById('registerPassword');
  const registerConfirmInput = document.getElementById('registerConfirmPassword');
  const registerSubmitBtn = document.getElementById('registerSubmitBtn');

  const forgotForm = document.getElementById('forgotForm');
  const forgotEmailInput = document.getElementById('forgotEmail');
  const forgotSubmitBtn = document.getElementById('forgotSubmitBtn');

  const goToRegisterBtn = document.getElementById('goToRegisterBtn');
  const goToForgotBtn = document.getElementById('goToForgotBtn');
  const goToLoginFromRegisterBtn = document.getElementById('goToLoginFromRegisterBtn');
  const goToLoginFromForgotBtn = document.getElementById('goToLoginFromForgotBtn');

  function clearAuthFeedback() {
    authFeedback.textContent = '';
    authFeedback.className = 'auth-feedback hidden';
  }

  function showAuthFeedback(message, type = 'error') {
    authFeedback.textContent = message;
    authFeedback.className = `auth-feedback auth-feedback-${type}`;
  }

  function showAuthView(view) {
    clearAuthFeedback();
    loginForm.classList.toggle('hidden', view !== 'login');
    registerForm.classList.toggle('hidden', view !== 'register');
    forgotForm.classList.toggle('hidden', view !== 'forgot');
  }

  goToRegisterBtn.addEventListener('click', () => {
    registerForm.reset();
    showAuthView('register');
  });

  goToForgotBtn.addEventListener('click', () => {
    forgotForm.reset();
    showAuthView('forgot');
  });

  goToLoginFromRegisterBtn.addEventListener('click', () => showAuthView('login'));
  goToLoginFromForgotBtn.addEventListener('click', () => showAuthView('login'));

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAuthFeedback();

    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;

    if (!email || !password) {
      showAuthFeedback('Preencha o e-mail e a senha para continuar.');
      return;
    }

    loginSubmitBtn.disabled = true;
    try {
      await signInWithEmailAndPassword(auth, email, password);
      loginForm.reset();
    } catch {
      showAuthFeedback(
        "E-mail ou senha inválidos. Verifique seus dados e tente novamente ou clique em 'Esqueci minha senha'."
      );
    } finally {
      loginSubmitBtn.disabled = false;
    }
  });

  registerForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAuthFeedback();

    const email = registerEmailInput.value.trim();
    const password = registerPasswordInput.value;
    const confirmPassword = registerConfirmInput.value;

    if (!email || !password || !confirmPassword) {
      showAuthFeedback('Preencha todos os campos obrigatórios.');
      return;
    }

    if (password.length < 6) {
      showAuthFeedback('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      showAuthFeedback('As senhas não coincidem. Verifique e tente novamente.');
      return;
    }

    registerSubmitBtn.disabled = true;
    try {
      await createUserWithEmailAndPassword(auth, email, password);
      registerForm.reset();
    } catch (error) {
      if (error.code === 'auth/email-already-in-use') {
        showAuthFeedback('Não foi possível concluir o cadastro com este e-mail.');
      } else if (error.code === 'auth/invalid-email') {
        showAuthFeedback('Informe um endereço de e-mail válido.');
      } else if (error.code === 'auth/weak-password') {
        showAuthFeedback('A senha escolhida é muito fraca. Use pelo menos 6 caracteres.');
      } else {
        showAuthFeedback('Não foi possível criar a conta. Tente novamente.');
      }
    } finally {
      registerSubmitBtn.disabled = false;
    }
  });

  forgotForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearAuthFeedback();

    const email = forgotEmailInput.value.trim();
    if (!email) {
      showAuthFeedback('Informe o e-mail cadastrado.');
      return;
    }

    forgotSubmitBtn.disabled = true;
    try {
      await sendPasswordResetEmail(auth, email);
    } catch {
      // Não expor se o e-mail está cadastrado ou não
    } finally {
      forgotSubmitBtn.disabled = false;
      forgotForm.reset();
      showAuthFeedback(
        'Se o endereço informado estiver cadastrado, você receberá um e-mail com as instruções para redefinir sua senha. Verifique sua caixa de entrada e também a pasta de spam.',
        'success'
      );
    }
  });

  logoutBtn.addEventListener('click', async () => {
    try {
      await signOut(auth);
    } catch (error) {
      console.error('Erro ao sair da conta:', error);
    }
  });

  // Init
  currentDateText.textContent = formatHeaderDate();
  renderTasks();

  onAuthStateChanged(auth, (user) => {
    if (unsubscribeTasks) {
      unsubscribeTasks();
      unsubscribeTasks = null;
    }

    if (user) {
      currentUser = user;
      userEmailDisplay.textContent = user.email || '';
      authScreen.classList.add('hidden');
      appShell.classList.remove('hidden');

      const tasksQuery = query(tasksCollection, where('userId', '==', user.uid));
      unsubscribeTasks = onSnapshot(
        tasksQuery,
        (snapshot) => {
          tasks = snapshot.docs
            .map((docSnap) => ({
              id: docSnap.id,
              ...docSnap.data(),
            }))
            .sort((a, b) => {
              const aTime = a.createdAt?.toMillis?.() ?? 0;
              const bTime = b.createdAt?.toMillis?.() ?? 0;
              return bTime - aTime;
            });
          renderTasks();
        },
        (error) => {
          console.error('Erro ao sincronizar tarefas com o Firestore:', error);
        }
      );
    } else {
      currentUser = null;
      tasks = [];
      renderTasks();
      appShell.classList.add('hidden');
      authScreen.classList.remove('hidden');
      showAuthView('login');
    }
  });
