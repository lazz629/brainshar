(() => {
    'use strict';

    // ============================================================
    //  Настройки (localStorage)
    // ============================================================
    const SETTINGS_KEY = 'brain_gym_settings';
    const DEFAULT_SETTINGS = {
        rounds: 10,
        vibration: false,
        theme: 'dark',
    };

    function loadSettings() {
        try {
            const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY));
            return { ...DEFAULT_SETTINGS, ...(raw || {}) };
        } catch { return { ...DEFAULT_SETTINGS }; }
    }

    function saveSettings(s) {
        try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* ignore */ }
    }

    let settings = loadSettings();

    function applySettings() {
        document.documentElement.setAttribute('data-theme', settings.theme);
        // UI в модалке
        document.querySelectorAll('#set-rounds button').forEach(b => {
            b.classList.toggle('active', Number(b.dataset.rounds) === settings.rounds);
        });
        $('#set-vibration').setAttribute('aria-pressed', String(settings.vibration));
        $('#set-theme').setAttribute('aria-pressed', String(settings.theme === 'light'));
    }

    function vibrate(pattern) {
        if (!settings.vibration) return;
        if (navigator.vibrate) navigator.vibrate(pattern);
    }

    // ============================================================
    //  Состояние
    // ============================================================
    const state = {
        game: 'math',
        level: 'easy',
        timerInterval: null,
        startTime: 0,
    };

    const $ = (s) => document.querySelector(s);
    const rand = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
    const shuffle = (arr) => {
        const a = arr.slice();
        for (let i = a.length - 1; i > 0; i--) {
            const j = rand(0, i);
            [a[i], a[j]] = [a[j], a[i]];
        }
        return a;
    };

    const formatTime = (ms) => {
        const t = Math.floor(ms / 1000);
        return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    };

    const GAME_NAMES = {
        math: 'Арифметика',
        twentyfour: '«24»',
        wordle: 'Слово',
        anagram: 'Анаграммы',
        syllables: 'Слоги',
    };
    const LEVEL_NAMES = { easy: 'Легкий', medium: 'Средний', hard: 'Сложный' };

    // ============================================================
    //  История (localStorage)
    // ============================================================
    const HISTORY_KEY = 'brain_gym_history';
    const HISTORY_MAX = 50;

    function loadHistory() {
        try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; }
        catch { return []; }
    }
    function saveHistory(list) {
        try { localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX))); }
        catch { /* ignore */ }
    }
    function addHistory(entry) {
        const list = loadHistory();
        list.unshift(entry);
        saveHistory(list);
    }
    function clearHistory() {
        try { localStorage.removeItem(HISTORY_KEY); } catch { /* ignore */ }
    }
    function formatDate(ts) {
        const d = new Date(ts);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    function renderHistory() {
        const list = loadHistory();
        const listEl = $('#history-list');
        const emptyEl = $('#history-empty');
        if (list.length === 0) {
            listEl.innerHTML = '';
            emptyEl.classList.remove('hidden');
            return;
        }
        emptyEl.classList.add('hidden');
        listEl.innerHTML = list.map(item => `
            <li class="history-item">
                <div class="history-title">${item.gameName} · ${item.levelName}</div>
                <div class="history-meta">
                    <span>${item.score}/${item.total} ${item.unit}</span>
                    <span>${item.time}</span>
                </div>
                <div class="history-date">${formatDate(item.date)}</div>
            </li>
        `).join('');
    }

    // ============================================================
    //  Экраны
    // ============================================================
    const screens = {
        home:       $('#screen-home'),
        math:       $('#screen-math'),
        twentyfour: $('#screen-twentyfour'),
        wordle:     $('#screen-wordle'),
        anagram:    $('#screen-anagram'),
        syllables:  $('#screen-syllables'),
        result:     $('#screen-result'),
        history:    $('#screen-history'),
    };

    function showScreen(name) {
        Object.values(screens).forEach(s => s.classList.remove('active'));
        screens[name].classList.add('active');
        window.scrollTo(0, 0);
    }

    // ============================================================
    //  Таймер
    // ============================================================
    function startTimer(el) {
        state.startTime = Date.now();
        el.textContent = '00:00';
        state.timerInterval = setInterval(() => {
            el.textContent = formatTime(Date.now() - state.startTime);
        }, 200);
    }
    function stopTimer() {
        clearInterval(state.timerInterval);
        state.timerInterval = null;
        return Date.now() - state.startTime;
    }

    // ============================================================
    //  Результат
    // ============================================================
    function showResult({ title, sublabel, score, total, unit, timeMs }) {
        $('#result-title').textContent = title;
        $('#result-sublabel').textContent = sublabel;
        $('#result-score').innerHTML = `${score}<span>/${total}</span>`;
        $('#result-unit').textContent = unit;
        $('#result-time').innerHTML = `Время: <strong>${formatTime(timeMs)}</strong>`;
        addHistory({
            gameName: GAME_NAMES[state.game],
            levelName: LEVEL_NAMES[state.level],
            score, total, unit,
            time: formatTime(timeMs),
            date: Date.now(),
        });
        showScreen('result');
    }

    function goHome() {
        stopTimer();
        showScreen('home');
    }

    // ============================================================
    //  ИГРА 1: АРИФМЕТИКА
    // ============================================================
    const MathGame = {
        total: 10,
        idx: 0,
        correct: 0,
        problems: [],
        accepting: true,
        el: {
            timer: $('#math-timer'),
            progress: $('#math-progress'),
            problem: $('#math-problem'),
            answer: $('#math-answer'),
            feedback: $('#math-feedback'),
        },
        genProblem(level) {
            let a, b, op, answer;
            const ops = {
                easy:   ['+', '-'],
                medium: ['+', '-', '×'],
                hard:   ['+', '-', '×', '÷'],
            }[level];
            op = ops[rand(0, ops.length - 1)];
            if (level === 'easy') {
                a = rand(1, 10); b = rand(1, 10);
                if (op === '-' && b > a) [a, b] = [b, a];
            } else if (level === 'medium') {
                if (op === '×') { a = rand(2, 9); b = rand(2, 9); }
                else {
                    a = rand(10, 50); b = rand(1, 30);
                    if (op === '-' && b > a) [a, b] = [b, a];
                }
            } else {
                if (op === '×') { a = rand(5, 15); b = rand(3, 12); }
                else if (op === '÷') { b = rand(2, 12); answer = rand(2, 15); a = b * answer; }
                else {
                    a = rand(20, 99); b = rand(10, 80);
                    if (op === '-' && b > a) [a, b] = [b, a];
                }
            }
            switch (op) {
                case '+': answer = a + b; break;
                case '-': answer = a - b; break;
                case '×': answer = a * b; break;
                case '÷': answer = a / b; break;
            }
            return { text: `${a} ${op} ${b}`, answer };
        },
        start(level) {
            this.total = settings.rounds;
            const seen = new Set();
            this.problems = [];
            let guard = 0;
            while (this.problems.length < this.total && guard < 1000) {
                const p = this.genProblem(level);
                if (!seen.has(p.text)) { seen.add(p.text); this.problems.push(p); }
                guard++;
            }
            this.idx = 0;
            this.correct = 0;
            this.accepting = true;
            showScreen('math');
            this.render();
            startTimer(this.el.timer);
        },
        render() {
            const p = this.problems[this.idx];
            this.el.problem.textContent = p.text;
            this.el.progress.textContent = `${this.idx + 1} / ${this.total}`;
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            this.el.answer.value = '';
            this.accepting = true;
            this.el.answer.focus();
        },
        submit() {
            if (!this.accepting) return;
            const raw = this.el.answer.value.trim();
            if (raw === '') return;
            this.accepting = false;
            const p = this.problems[this.idx];
            if (Number(raw) === p.answer) {
                this.correct++;
                this.el.feedback.textContent = 'Верно';
                this.el.feedback.className = 'feedback correct';
            } else {
                vibrate(80);
                this.el.feedback.textContent = `Неверно — ${p.answer}`;
                this.el.feedback.className = 'feedback wrong';
            }
            setTimeout(() => {
                this.idx++;
                if (this.idx >= this.total) {
                    const time = stopTimer();
                    showResult({
                        title: 'Ты молодец',
                        sublabel: 'твой результат',
                        score: this.correct, total: this.total,
                        unit: 'правильных', timeMs: time,
                    });
                } else this.render();
            }, 500);
        },
    };

    // ============================================================
    //  ИГРА 2: «24»
    // ============================================================
    const TwentyFour = {
        total: 5, idx: 0, solved: 0, puzzles: [],
        el: {
            timer: $('#tf-timer'),
            progress: $('#tf-progress'),
            numbers: $('#tf-numbers'),
            answer: $('#tf-answer'),
            feedback: $('#tf-feedback'),
            skip: $('#tf-skip'),
        },
        checkExpr(expr, nums) {
            expr = expr.replace(/\s+/g, '').replace(/,/g, '.');
            if (!/^[0-9+\-*/().]+$/.test(expr)) return false;
            const used = (expr.match(/\d+/g) || []).map(Number);
            if (used.length !== nums.length) return false;
            const a = used.slice().sort((x, y) => x - y);
            const b = nums.slice().sort((x, y) => x - y);
            if (a.join(',') !== b.join(',')) return false;
            let val;
            try { val = Function(`"use strict";return (${expr})`)(); }
            catch { return false; }
            return typeof val === 'number' && isFinite(val) && Math.abs(val - 24) < 1e-6;
        },
        makeSolvable() {
            const solve = (arr) => {
                if (arr.length === 1) return Math.abs(arr[0] - 24) < 1e-6;
                for (let i = 0; i < arr.length; i++) {
                    for (let j = 0; j < arr.length; j++) {
                        if (i === j) continue;
                        const rest = arr.filter((_, k) => k !== i && k !== j);
                        const a = arr[i], b = arr[j];
                        const candidates = [a + b, a - b, a * b];
                        if (Math.abs(b) > 1e-9) candidates.push(a / b);
                        for (const c of candidates) if (solve([...rest, c])) return true;
                    }
                }
                return false;
            };
            for (let attempt = 0; attempt < 500; attempt++) {
                const nums = [rand(1, 9), rand(1, 9), rand(1, 9), rand(1, 9)];
                if (solve(nums)) return nums;
            }
            return [4, 6, 2, 3];
        },
        start(level) {
            this.total = settings.rounds;
            this.idx = 0; this.solved = 0; this.puzzles = [];
            for (let i = 0; i < this.total; i++) this.puzzles.push(this.makeSolvable());
            showScreen('twentyfour');
            this.render();
            startTimer(this.el.timer);
        },
        render() {
            const nums = this.puzzles[this.idx];
            this.el.numbers.innerHTML = nums.map(n => `<div class="tf-num">${n}</div>`).join('');
            this.el.progress.textContent = `${this.idx + 1} / ${this.total}`;
            this.el.answer.value = '';
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            this.el.answer.focus();
        },
        submit() {
            const expr = this.el.answer.value.trim();
            if (!expr) return;
            const nums = this.puzzles[this.idx];
            if (this.checkExpr(expr, nums)) {
                this.solved++;
                this.el.feedback.textContent = 'Верно';
                this.el.feedback.className = 'feedback correct';
                setTimeout(() => this.next(), 600);
            } else {
                vibrate(80);
                this.el.feedback.textContent = 'Не то — попробуй ещё';
                this.el.feedback.className = 'feedback wrong';
            }
        },
        next() {
            this.idx++;
            if (this.idx >= this.total) {
                const time = stopTimer();
                showResult({
                    title: 'Ты молодец',
                    sublabel: 'твой результат',
                    score: this.solved, total: this.total,
                    unit: 'задач', timeMs: time,
                });
            } else this.render();
        },
        skip() {
            this.el.feedback.textContent = 'Пропущено';
            this.el.feedback.className = 'feedback wrong';
            setTimeout(() => this.next(), 400);
        },
    };

    // ============================================================
    //  ИГРА 3: WORDLE
    // ============================================================
    const WORDS = {
        4: ['крот','слон','море','печь','роза','зима','снег','лиса','волк','свет','тень','поле','река','гора','луна','стол','стул','окно','пила'],
        5: ['яблоко','солнце','ветер','берег','дорога','птица','камень','палец','город','дерево','лампа','книга','мышка','зебра','кошка','собака','рыбка','школа','ветка','радуга'],
        6: ['молоко','дерево','облако','золото','колесо','яблоня','радуга','корова','капуста','морковь','чеснок','помидор','огурец','картина','музыка','телефон','камень','дорога','береза','собака'],
    };

    const Wordle = {
        maxAttempts: 5,
        word: '', attempts: 0, len: 0, done: false,
        round: 0, total: 1, wins: 0,
        el: {
            timer: $('#wordle-timer'),
            attempts: $('#wordle-attempts'),
            hint: $('#wordle-hint'),
            grid: $('#wordle-grid'),
            input: $('#wordle-input'),
            feedback: $('#wordle-feedback'),
        },
        start(level) {
            this.total = settings.rounds;
            this.round = 0;
            this.wins = 0;
            this.level = level;
            showScreen('wordle');
            startTimer(this.el.timer);
            this.startRound();
        },
        startRound() {
            const len = { easy: 4, medium: 5, hard: 6 }[this.level];
            const pool = WORDS[len];
            this.word = pool[rand(0, pool.length - 1)].toLowerCase();
            this.len = len;
            this.attempts = 0;
            this.done = false;
            this.el.hint.textContent = `слово ${this.round + 1} / ${this.total} — из ${len} букв`;
            this.el.input.maxLength = len;
            this.el.input.value = '';
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            this.renderGrid();
            this.updateProgress();
            this.el.input.focus();
        },
        renderGrid() {
            const rows = [];
            for (let r = 0; r < this.maxAttempts; r++) {
                const cells = [];
                for (let c = 0; c < this.len; c++) {
                    cells.push(`<div class="wordle-cell" data-r="${r}" data-c="${c}"></div>`);
                }
                rows.push(`<div class="wordle-row">${cells.join('')}</div>`);
            }
            this.el.grid.innerHTML = rows.join('');
        },
        updateProgress() {
            this.el.attempts.textContent = `попытка ${Math.min(this.attempts + 1, this.maxAttempts)} / ${this.maxAttempts}`;
        },
        submit() {
            if (this.done) return;
            const guess = this.el.input.value.toLowerCase().trim();
            if (guess.length !== this.len) {
                this.el.feedback.textContent = `нужно ${this.len} букв`;
                this.el.feedback.className = 'feedback wrong';
                return;
            }
            if (!/^[а-яё]+$/i.test(guess)) {
                this.el.feedback.textContent = 'только русские буквы';
                this.el.feedback.className = 'feedback wrong';
                return;
            }
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            const row = this.attempts;
            const target = this.word.split('');
            const result = new Array(this.len).fill('absent');
            const letterPool = {};
            for (let i = 0; i < this.len; i++) {
                if (guess[i] === target[i]) {
                    result[i] = 'correct';
                    target[i] = null;
                } else {
                    letterPool[target[i]] = (letterPool[target[i]] || 0) + 1;
                }
            }
            for (let i = 0; i < this.len; i++) {
                if (result[i] === 'correct') continue;
                const ch = guess[i];
                if (letterPool[ch] > 0) { result[i] = 'present'; letterPool[ch]--; }
            }
            for (let c = 0; c < this.len; c++) {
                const cell = this.el.grid.querySelector(`[data-r="${row}"][data-c="${c}"]`);
                cell.textContent = guess[c].toUpperCase();
                cell.classList.add(result[c]);
            }
            this.attempts++;
            this.el.input.value = '';
            if (guess === this.word) {
                this.done = true;
                this.wins++;
                this.el.feedback.textContent = 'Угадано!';
                this.el.feedback.className = 'feedback correct';
                setTimeout(() => this.nextRound(), 800);
                return;
            }
            if (this.attempts >= this.maxAttempts) {
                this.done = true;
                vibrate(80);
                this.el.feedback.textContent = `Слово было: ${this.word.toUpperCase()}`;
                this.el.feedback.className = 'feedback wrong';
                setTimeout(() => this.nextRound(), 1500);
                return;
            }
            this.updateProgress();
            this.el.input.focus();
        },
        nextRound() {
            this.round++;
            if (this.round >= this.total) {
                const time = stopTimer();
                showResult({
                    title: this.wins === this.total ? 'Идеально' : 'Ты молодец',
                    sublabel: 'твой результат',
                    score: this.wins, total: this.total,
                    unit: 'слов угадано', timeMs: time,
                });
            } else {
                this.startRound();
            }
        },
    };

    // ============================================================
    //  ИГРА 4: АНАГРАММЫ
    // ============================================================
    const ANA_WORDS = {
        easy:   ['кот','дом','лес','сок','нос','рак','сон','мир','час','лук','мяч','сад','год','бег','вес','мост','снег','стол','рука','окно'],
        medium: ['яблоко','молоко','собака','корова','дерево','золото','колесо','картина','музыка','лампа','школа','дорога','птица','камень','берег','радуга','корзина','посуда','планета'],
        hard:   ['компьютер','программа','телефон','библиотека','университет','информация','путешествие','образование','электричество','понедельник','преподаватель','конструктор','лаборатория','изображение','пространство'],
    };

    const Anagram = {
        total: 5, idx: 0, correct: 0, words: [],
        el: {
            timer: $('#ana-timer'),
            progress: $('#ana-progress'),
            letters: $('#ana-letters'),
            answer: $('#ana-answer'),
            feedback: $('#ana-feedback'),
            skip: $('#ana-skip'),
        },
        start(level) {
            this.total = settings.rounds;
            const pool = ANA_WORDS[level].slice();
            this.words = [];
            const seen = new Set();
            let guard = 0;
            while (this.words.length < this.total && guard < 1000) {
                const w = pool[rand(0, pool.length - 1)];
                if (!seen.has(w)) { seen.add(w); this.words.push(w); }
                guard++;
            }
            this.idx = 0; this.correct = 0;
            showScreen('anagram');
            this.render();
            startTimer(this.el.timer);
        },
        render() {
            const word = this.words[this.idx];
            const letters = shuffle(word.split(''));
            this.el.letters.innerHTML = letters.map(l => `<div class="ana-chip">${l.toUpperCase()}</div>`).join('');
            this.el.progress.textContent = `${this.idx + 1} / ${this.total}`;
            this.el.answer.value = '';
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            this.el.answer.focus();
        },
        submit() {
            const word = this.words[this.idx];
            const guess = this.el.answer.value.toLowerCase().trim();
            if (guess === word.toLowerCase()) {
                this.correct++;
                this.el.feedback.textContent = 'Верно';
                this.el.feedback.className = 'feedback correct';
                setTimeout(() => this.next(), 500);
            } else {
                vibrate(80);
                this.el.feedback.textContent = 'Не то — попробуй ещё';
                this.el.feedback.className = 'feedback wrong';
            }
        },
        next() {
            this.idx++;
            if (this.idx >= this.total) {
                const time = stopTimer();
                showResult({
                    title: 'Ты молодец',
                    sublabel: 'твой результат',
                    score: this.correct, total: this.total,
                    unit: 'слов', timeMs: time,
                });
            } else this.render();
        },
        skip() {
            const word = this.words[this.idx];
            this.el.feedback.textContent = `Это было: ${word.toUpperCase()}`;
            this.el.feedback.className = 'feedback wrong';
            setTimeout(() => this.next(), 800);
        },
    };

    // ============================================================
    //  ИГРА 5: СЛОГИ
    // ============================================================
    const SYL_SETS = {
        easy: [
            { syls: ['ма','ши','на','ка'],   words: ['машина','маша','шина','каша','мина','наша','шишка','мак'] },
            { syls: ['ко','ро','ва','са'],   words: ['корова','роса','кора','сова','ворона','коса','рова'] },
            { syls: ['ле','то','со','лн'],   words: ['лето','солнце','тело','село','нос','сон'] },
            { syls: ['ру','ка','во','да'],   words: ['рука','вода','рукав','кора','руда','вар'] },
            { syls: ['го','ло','ва','са'],   words: ['голова','голос','сова','волос','гора'] },
        ],
        medium: [
            { syls: ['пе','ре','ход','ник'], words: ['переход','переходник','ход','ник','перец','пение'] },
            { syls: ['мо','ло','ко','воз'],  words: ['молоко','воз','молот','вол','кол'] },
            { syls: ['са','мо','лёт','чик'], words: ['самолёт','лётчик','сам','лёт','молот','сок'] },
            { syls: ['кра','со','та','да'],  words: ['красота','краска','сода','роса','кора'] },
            { syls: ['у','чи','тель','ни','ца'], words: ['учитель','учительница','ученица','цель','тело'] },
        ],
        hard: [
            { syls: ['пе','да','го','ги','ка'], words: ['педагогика','педагог','логика','гигиена','погода'] },
            { syls: ['э','лек','тро','стан','ци','я'], words: ['электростанция','электрик','станция','секция','лекция'] },
            { syls: ['фо','то','син','тез','ап','па','рат'], words: ['фотосинтез','фотоаппарат','аппарат','синтез','папа'] },
            { syls: ['ве','ло','си','пед','ный'], words: ['велосипедный','велосипед','весло','песня','синий'] },
            { syls: ['про','грам','ми','ро','ва','ни','е'], words: ['программирование','программа','грамм','мир','роман'] },
        ],
    };

    const Syllables = {
        level: 'easy',
        round: 0,
        total: 1,
        set: null,
        found: new Set(),
        totalFound: 0,
        totalPossible: 0,
        el: {
            timer: $('#syl-timer'),
            progress: $('#syl-progress'),
            syllables: $('#syl-syllables'),
            answer: $('#syl-answer'),
            feedback: $('#syl-feedback'),
            words: $('#syl-words'),
            finish: $('#syl-finish'),
        },
        start(level) {
            this.level = level;
            this.total = settings.rounds;
            this.round = 0;
            this.totalFound = 0;
            this.totalPossible = 0;
            showScreen('syllables');
            startTimer(this.el.timer);
            this.startRound();
        },
        startRound() {
            const pool = SYL_SETS[this.level];
            this.set = pool[rand(0, pool.length - 1)];
            this.found = new Set();
            this.el.hint = document.querySelector('#screen-syllables .hint');
            this.el.hint.textContent = `набор ${this.round + 1} / ${this.total} — слова из слогов`;
            this.el.syllables.innerHTML = this.set.syls.map(s => `<div class="ana-chip">${s}</div>`).join('');
            this.el.answer.value = '';
            this.el.feedback.textContent = '';
            this.el.feedback.className = 'feedback';
            this.el.words.innerHTML = '';
            this.el.progress.textContent = `0 / ${this.set.words.length} слов`;
            this.el.answer.focus();
        },
        canBuild(word) {
            const syls = this.set.syls;
            const memo = new Set();
            const tryBuild = (pos) => {
                if (pos === word.length) return true;
                if (memo.has(pos)) return false;
                memo.add(pos);
                for (const s of syls) if (word.startsWith(s, pos) && tryBuild(pos + s.length)) return true;
                return false;
            };
            return tryBuild(0);
        },
        submit() {
            const guess = this.el.answer.value.toLowerCase().trim();
            if (!guess) return;
            const allowed = this.set.words.map(w => w.toLowerCase());
            if (!allowed.includes(guess)) {
                vibrate(80);
                this.el.feedback.textContent = 'нет такого слова в наборе';
                this.el.feedback.className = 'feedback wrong';
                return;
            }
            if (this.found.has(guess)) {
                this.el.feedback.textContent = 'уже найдено';
                this.el.feedback.className = 'feedback wrong';
                return;
            }
            if (!this.canBuild(guess)) {
                vibrate(80);
                this.el.feedback.textContent = 'не собирается из этих слогов';
                this.el.feedback.className = 'feedback wrong';
                return;
            }
            this.found.add(guess);
            this.el.feedback.textContent = 'Есть!';
            this.el.feedback.className = 'feedback correct';
            this.el.answer.value = '';
            const li = document.createElement('li');
            li.textContent = guess;
            this.el.words.appendChild(li);
            this.el.progress.textContent = `${this.found.size} / ${this.set.words.length} слов`;
            this.el.answer.focus();
        },
        finish() {
            this.totalFound += this.found.size;
            this.totalPossible += this.set.words.length;
            this.round++;
            if (this.round >= this.total) {
                const time = stopTimer();
                showResult({
                    title: 'Ты молодец',
                    sublabel: 'твой результат',
                    score: this.totalFound, total: this.totalPossible,
                    unit: 'слов найдено', timeMs: time,
                });
            } else {
                this.startRound();
            }
        },
    };

    // ============================================================
    //  Главный экран
    // ============================================================
    const gameList = $('#game-list');
    const levelToggle = $('#level-toggle');

    gameList.addEventListener('click', (e) => {
        const btn = e.target.closest('.game-option');
        if (!btn) return;
        gameList.querySelectorAll('.game-option').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        state.game = btn.dataset.game;
    });

    levelToggle.addEventListener('click', (e) => {
        const btn = e.target.closest('.level-option');
        if (!btn) return;
        levelToggle.querySelectorAll('.level-option').forEach(b => b.classList.remove('selected'));
        btn.classList.add('selected');
        state.level = btn.dataset.level;
    });

    $('#btn-start').addEventListener('click', () => {
        switch (state.game) {
            case 'math':       MathGame.start(state.level); break;
            case 'twentyfour': TwentyFour.start(state.level); break;
            case 'wordle':     Wordle.start(state.level); break;
            case 'anagram':    Anagram.start(state.level); break;
            case 'syllables':  Syllables.start(state.level); break;
        }
    });

    $('#btn-home').addEventListener('click', goHome);
    document.querySelectorAll('[data-back]').forEach(btn => btn.addEventListener('click', goHome));

    // ============================================================
    //  Привязка ввода
    // ============================================================
    $('#math-answer').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); MathGame.submit(); }
    });
    $('#math-answer').addEventListener('change', () => MathGame.submit());

    $('#tf-answer').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); TwentyFour.submit(); }
    });
    $('#tf-skip').addEventListener('click', () => TwentyFour.skip());

    $('#wordle-input').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); Wordle.submit(); }
    });
    $('#wordle-input').addEventListener('change', () => Wordle.submit());

    $('#ana-answer').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); Anagram.submit(); }
    });
    $('#ana-answer').addEventListener('change', () => Anagram.submit());
    $('#ana-skip').addEventListener('click', () => Anagram.skip());

    $('#syl-answer').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); Syllables.submit(); }
    });
    $('#syl-finish').addEventListener('click', () => Syllables.finish());

    // ============================================================
    //  Настройки — обработчики
    // ============================================================
    $('#set-rounds').addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-rounds]');
        if (!btn) return;
        settings.rounds = Number(btn.dataset.rounds);
        saveSettings(settings);
        applySettings();
    });

    $('#set-vibration').addEventListener('click', () => {
        settings.vibration = !settings.vibration;
        saveSettings(settings);
        applySettings();
        if (settings.vibration) vibrate(30); // короткий фидбек
    });

    $('#set-theme').addEventListener('click', () => {
        settings.theme = settings.theme === 'light' ? 'dark' : 'light';
        saveSettings(settings);
        applySettings();
        // обновить theme-color у браузера
        document.querySelector('meta[name="theme-color"]')
            .setAttribute('content', settings.theme === 'light' ? '#f5f5f5' : '#1a1a1a');
    });

    // ============================================================
    //  Нижнее меню + История + модалки
    // ============================================================
    const modalAbout = $('#modal-about');
    const modalSettings = $('#modal-settings');

    $('#nav-about').addEventListener('click', () => modalAbout.classList.add('active'));
    $('#nav-settings').addEventListener('click', () => modalSettings.classList.add('active'));
    $('#nav-history').addEventListener('click', () => { renderHistory(); showScreen('history'); });

    $('#btn-clear-history').addEventListener('click', () => {
        clearHistory();
        renderHistory();
    });

    document.querySelectorAll('[data-close-modal]').forEach(btn => {
        btn.addEventListener('click', () => btn.closest('.modal-overlay').classList.remove('active'));
    });
    [modalAbout, modalSettings].forEach(m => {
        m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('active'); });
    });

    // ============================================================
    //  Инициализация
    // ============================================================
    applySettings();
    document.querySelector('meta[name="theme-color"]')
        .setAttribute('content', settings.theme === 'light' ? '#f5f5f5' : '#1a1a1a');
})();