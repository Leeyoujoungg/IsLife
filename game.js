// js는 AI로 마무리 하였습니다.

// ─── 효과음 (외부 파일 없이 Web Audio API로 즉석 생성) ───────
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();

function playTone(freq, duration, type = 'square', volume = 0.08) {
    const osc  = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.value = volume;
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.stop(audioCtx.currentTime + duration);
}
function playTypingClick() { playTone(700 + Math.random() * 300, 0.045, 'square',   0.05); }
function playFootstep()    { playTone(140 + Math.random() * 30,  0.08,  'square',   0.07); }
function playEatBite()     { playTone(180 + Math.random() * 60,  0.14,  'triangle', 0.06); }
function playRustle()      { playTone(900 + Math.random() * 600, 0.05, 'sawtooth', 0.04); }
function playPrintTick()   { playTone(300 + Math.random() * 150, 0.045, 'sawtooth', 0.045); }
function playThud()        { playTone(90, 0.18, 'square', 0.12); } // 영수증 착지

function playSequence(fn, times, interval) {
    for (let i = 0; i < times; i++) setTimeout(fn, i * interval);
}

// ─── 씬 설정 ──────────────────────────────────────────
// hotspots: { xRatio, hint?, type?, next? }
//   - hint 없으면 장식용(상호작용 없음)
//   - type: 'door'(next 씬으로 이동) | 'eat' | 'sleep' | 'work'
//   - 실제 동작은 triggerHotspot() 에서 한 번에 처리
const SCENES = {

    monHome: {
        bgWidth: 2542,
        spawn: 'right',   // 오른쪽에서 시작 → 왼쪽 문으로 나간다
        hotspots: [
            { xRatio: 0.12,
                hint: '[ SPACE ] 출근하기', type: 'door', next: 'morningStreet' },
        ],
        caption:  () => `${dayCode()}. ...또 하루가 밝았다.`,
        caption2: () => state.day === 1
            ? '← 를 눌러 출근하러 가자..'
            : '늦겠다..얼른 출근하자..',
        dayLabel: () => `${dayCode()} 아침 7:00`,
    },

    morningStreet: {
        bgWidth: 3478,
        spawn: 'left',    // 집에서 나와 왼쪽→오른쪽으로 이동
        hotspots: [
            { xRatio: 0.87,
                hint: '[ SPACE ] 회사 들어가기', type: 'door', next: 'office' },
        ],
        caption:  () => state.day === 1 ? '출근이다..' : '오늘도 출근이네...',
        caption2: () => state.day === 1 ? '출근길은 → 으로 금방 도착할 것 같다..' : null,
        midXRatio: 0.5,   // 길 중간쯤 왔을 때 한 번 표시
        midCaption: () => state.day === 1
            ? '맛있는 냄새가 난다...오늘 일찍 퇴근하고 먹을까..'
            : '배에서 꼬르륵 거린다.. 오늘은 꼭 정시 퇴근하자..',
        dayLabel: () => `${dayCode()} 출근길`,
    },

    office: {
        bgWidth: 1538,
        static: true,     // 플레이어 스프라이트 숨김 (이미지에 이미 앉아있는 모습)
        hotspots: [
            { xRatio: 0.46,
                hint: '[ SPACE ] 업무 시작', type: 'work' },
        ],
        caption:  '오늘도 똑같은 하루가 시작된다.',
        dayLabel: () => `${dayCode()} 업무중`,
    },

    nightStreet: {
        bgWidth: 3478,
        spawn: 'right',   // 회사 쪽(오른쪽)에서 시작해 집(왼쪽)으로 이동
        hotspots: [
            { xRatio: 0.48,
                hint: () => state.day === 1 ? '[ SPACE ] 밥 먹기' : '[ SPACE ] 빵 사가기',
                type: 'eat',
                extraCaption: () => state.day === 1
                    ? '맛있는 냄새난다....음식점이 아직까지도 열고 있네..'
                    : '고소한 빵냄새가 난다.. 사갈까' },
            { xRatio: 0.09,
                hint: '[ SPACE ] 집 가기', type: 'door', next: 'nightHome' },
        ],
        caption:  '오늘도 야근이야...배가 고프다..',
        dayLabel: () => `${dayCode()} 퇴근길`,
    },

    nightHome: {
        bgWidth: 2542,
        spawn: 'left',    // 집에 들어와서 오른쪽 침대로 이동
        hotspots: [
            { xRatio: 0.87,
                hint: '[ SPACE ] 잠자기...', type: 'sleep',
                extraCaption: () => state.day === 2 ? '피곤하네...빨리 자자' : null },
        ],
        caption:  () => state.day === 1
            ? '피곤하네....침대로 얼른가자'
            : '너무 배고파서 올라오면서 먹었는데... 맛있다.',
        dayLabel: () => `${dayCode()} 밤`,
    },
};

// ─── 업무 타이핑 미니게임 단어 (임시 - 추후 교체 가능) ───────
const WORK_WORDS = ['REPORT', 'MEETING', 'DEADLINE', 'OVERTIME', 'BUDGET'];

// ─── 상태 ─────────────────────────────────────────────
const state = {
    scene: 'title',
    day: 1,
    playerX: 80,
    bgOffset: 0,
    bgRenderWidth: 0,
    direction: 1,
    keys: {},
    activeHotspot: null,
    midShown: false,      // 씬 중간 위치 캡션 1회 표시 여부
    locked: false,       // 씬 전환/이벤트 중 입력 잠금
    typingOpen: false,
    animFrame: null,
};

// ─── 상수 ─────────────────────────────────────────────
const GAME_W        = 1280;
const GAME_H        = 720;
const PLAYER_W      = 351;   // 원본 1프레임 크기 그대로
const PLAYER_SPEED  = 3;   // 속도 더 낮춤
const HOTSPOT_RANGE = 140;

// ─── DOM 참조 ──────────────────────────────────────────
const titleScreen     = document.getElementById('titleScreen');
const gameScene       = document.getElementById('gameScene');
const bgLayer         = document.getElementById('bgLayer');
const sceneBgEls      = document.querySelectorAll('.scene-bg');
const player          = document.getElementById('player');
const fadeOverlay     = document.getElementById('fadeOverlay');
const hintEl          = document.getElementById('hint');
const captionEl       = document.getElementById('caption');
const dayText         = document.getElementById('dayText');
const typingPanel     = document.getElementById('typingPanel');
const typingWordEl    = document.getElementById('typingWord');
const typingProgressEl = document.getElementById('typingProgress');
const endingPanel     = document.getElementById('endingPanel');

// ─── 화면 꽉 차게: scale 계산 ─────────────────────────
function resizeGame() {
    const scaleX = window.innerWidth  / GAME_W;
    const scaleY = window.innerHeight / GAME_H;
    const scale  = Math.min(scaleX, scaleY);
    document.getElementById('gameContainer').style.setProperty('--scale', scale);
}
window.addEventListener('resize', resizeGame);
resizeGame();

// ─── 유틸 ─────────────────────────────────────────────
function fadeIn(callback) {
    fadeOverlay.classList.add('dark');
    setTimeout(callback, 650);
}
function fadeOut() {
    fadeOverlay.classList.remove('dark');
}
function showCaption(text, duration) {
    captionEl.textContent = text;
    captionEl.classList.add('show');
    if (duration) setTimeout(() => captionEl.classList.remove('show'), duration);
}
function showHint(text) {
    hintEl.textContent = text;
    hintEl.classList.add('show');
}
function hideHint() {
    hintEl.classList.remove('show');
}

// 함수/문자열 둘 다 처리 (day별로 달라지는 캡션/힌트용)
function resolveText(val) {
    return typeof val === 'function' ? val() : val;
}

// day=1 → "D-2", day=2 → "D-1" (한 달=2일, D-day가 엔딩)
function dayCode() {
    return `D-${3 - state.day}`;
}

// 씬의 캡션을 가져옴 (monHome처럼 day가 들어가는 경우만 함수, 나머지는 문자열)
function getCaption(sceneName) {
    return resolveText(SCENES[sceneName].caption);
}

// caption2가 있으면 첫 캡션 표시 후 3초 뒤 이어서 표시
function scheduleCaption2(sceneName) {
    const sc = SCENES[sceneName];
    if (!sc.caption2) return;
    setTimeout(() => {
        const c2 = resolveText(sc.caption2);
        if (c2) showCaption(c2, 3000);
    }, 3000);
}

// ─── 씬 로드 ──────────────────────────────────────────
function loadScene(sceneName) {
    const sc = SCENES[sceneName];
    state.scene = sceneName;
    state.activeHotspot = null;
    state.midShown = false;
    sc.hotspots.forEach(h => { h.used = false; h.extraShown = false; });
    hideHint();

    // 배경 전환: 이미지 경로는 style.css에 이미 선언되어 있음, .active만 토글
    sceneBgEls.forEach(el => el.classList.remove('active'));
    document.getElementById('bg-' + sceneName).classList.add('active');

    dayText.textContent = sc.dayLabel();
    state.bgRenderWidth = sc.bgWidth;
    const maxOffset = Math.max(0, state.bgRenderWidth - GAME_W);

    if (sc.static) {
        // 업무 씬: 플레이어 숨기고, 힌트 바로 표시
        player.style.display = 'none';
        state.bgOffset = 0;
        showHint(resolveText(sc.hotspots[0].hint));
    } else {
        player.style.display = 'block';

        if (sc.spawn === 'right') {
            state.bgOffset  = maxOffset;
            state.playerX   = GAME_W - PLAYER_W - 20;
            state.direction = -1;
        } else {
            state.bgOffset  = 0;
            state.playerX   = 20;
            state.direction = 1;
        }
    }

    renderBg();
    renderPlayer();
    checkHotspots();
}

// ─── 렌더 ─────────────────────────────────────────────
function renderBg() {
    bgLayer.style.transform = `translateX(${-state.bgOffset}px)`;
}
function renderPlayer() {
    const clampedX = Math.max(20, Math.min(state.playerX, GAME_W - PLAYER_W - 20));
    player.style.left = clampedX + 'px';
    player.dataset.dir = state.direction === 1 ? 'right' : 'left';
}

// ─── 핫스팟(문/오브젝트) 근접 판정 ─────────────────────
function checkHotspots() {
    const sc = SCENES[state.scene];
    if (sc.static) return;

    const playerCenter = state.playerX + PLAYER_W / 2;
    let found = null;

    for (const hs of sc.hotspots) {
        if (!hs.hint || hs.used) continue;
        const hsX = hs.xRatio * state.bgRenderWidth - state.bgOffset;
        if (Math.abs(playerCenter - hsX) < HOTSPOT_RANGE) {
            found = hs;
            break;
        }
    }

    if (found !== state.activeHotspot) {
        state.activeHotspot = found;
        if (found) {
            showHint(resolveText(found.hint));
            if (found.extraCaption && !found.extraShown) {
                const extra = resolveText(found.extraCaption);
                if (extra) {
                    found.extraShown = true;
                    showCaption(extra, 3000);
                }
            }
        } else {
            hideHint();
        }
    }
}

// ─── 씬 중간 지점 캡션 (한 번만 표시) ──────────────────
function checkMidCaption() {
    const sc = SCENES[state.scene];
    if (!sc.midXRatio || state.midShown) return;

    const playerCenter = state.playerX + PLAYER_W / 2;
    const midX = sc.midXRatio * state.bgRenderWidth - state.bgOffset;

    if (Math.abs(playerCenter - midX) < HOTSPOT_RANGE) {
        state.midShown = true;
        showCaption(resolveText(sc.midCaption), 3000);
    }
}

// ─── 업데이트 ─────────────────────────────────────────
function update(dt) {
    if (state.locked || state.typingOpen) return;

    const sc = SCENES[state.scene];
    if (sc.static) return;

    const speed = PLAYER_SPEED * dt;
    let moving = false;

    if (state.keys['ArrowRight'] || state.keys['d'] || state.keys['D']) {
        state.direction = 1;
        moving = true;

        const maxOffset = Math.max(0, state.bgRenderWidth - GAME_W);
        const playerRight = state.playerX + PLAYER_W;

        if (playerRight < GAME_W * 0.55) {
            state.playerX += speed;
        } else if (state.bgOffset < maxOffset) {
            state.bgOffset = Math.min(state.bgOffset + speed, maxOffset);
        } else {
            state.playerX = Math.min(state.playerX + speed, GAME_W - PLAYER_W - 20);
        }
    }

    if (state.keys['ArrowLeft'] || state.keys['a'] || state.keys['A']) {
        state.direction = -1;
        moving = true;

        if (state.bgOffset > 0 && state.playerX < GAME_W * 0.45) {
            state.bgOffset = Math.max(state.bgOffset - speed, 0);
        } else {
            state.playerX = Math.max(state.playerX - speed, 20);
        }
    }

    player.dataset.walking = moving ? 'true' : 'false';

    renderBg();
    renderPlayer();
    checkHotspots();
    checkMidCaption();
}

// ─── 게임 루프 ────────────────────────────────────────
let lastTime = null;

function gameLoop(now) {
    if (lastTime === null) lastTime = now;
    const dt = Math.min((now - lastTime) / (1000 / 60), 3); // 60fps 기준 배수, 너무 튀면 3배로 제한
    lastTime = now;

    if (state.scene !== 'title') update(dt);
    state.animFrame = requestAnimationFrame(gameLoop);
}

// ─── 핫스팟 동작 실행 (한 곳에서 모아서 처리) ───────────
function triggerHotspot(hotspot) {
    switch (hotspot.type) {
        case 'door':  goNext(hotspot.next); break;
        case 'eat':   eatFood(hotspot);     break;
        case 'sleep': sleep();              break;
        case 'work':  openTyping();         break;
    }
}

// ─── 씬 전환 (문/통로 이동) ────────────────────────────
function goNext(nextScene) {
    if (state.locked) return;
    state.locked = true;
    hideHint();
    fadeIn(() => {
        loadScene(nextScene);
        fadeOut();
        setTimeout(() => {
            showCaption(getCaption(nextScene), 3000);
            scheduleCaption2(nextScene);
            state.locked = false;
        }, 300);
    });
}

// ─── 국밥(1일차) / 빵 사가기(2일차) ────────────────────
function eatFood(hotspot) {
    if (state.locked) return;
    state.locked = true;
    hotspot.used = true;     // 한 번 하면 다시 발동 안 함
    hideHint();

    const isDay2     = state.day >= 2;
    const duringText = isDay2 ? '빵을 사는 중..'                : '밥을 먹는 중..';
    const afterText  = isDay2 ? '집가서 먹어야지..시간이 될까..' : '아 식곤증...집으로 얼른가자';
    const sound      = isDay2 ? playRustle : playEatBite;
    const interval   = isDay2 ? 120 : 300;

    fadeIn(() => {
        showCaption(duringText, 0);
        playSequence(sound, 5, interval);

        setTimeout(() => {
            fadeOut();
            setTimeout(() => {
                showCaption(afterText, 2500);
                state.locked = false;
            }, 300);
        }, 1800);
    });
}

// ─── 잠자기 → 다음날 아침 (단, 2일차면 한 달 경과 → 엔딩) ───
function sleep() {
    if (state.locked) return;
    state.locked = true;
    hideHint();

    fadeIn(() => {
        if (state.day >= 2) {
            showEnding();
            return;
        }
        state.day += 1;
        loadScene('monHome');
        fadeOut();
        setTimeout(() => {
            showCaption(getCaption('monHome'), 3000);
            scheduleCaption2('monHome');
            state.locked = false;
        }, 300);
    });
}

// ─── 엔딩: "한 달이 지났습니다" → 급여명세서가 내려옴 ───
function showEnding() {
    dayText.textContent = '한 달 후...';
    showCaption('한 달이 지났습니다...', 0);

    setTimeout(() => {
        captionEl.classList.remove('show');
        endingPanel.classList.add('show');
        playSequence(playPrintTick, 28, 55); // 영수증 내려오는 동안 "드르르륵"

        setTimeout(() => {
            playThud();           // 영수증이 다 내려와서 "탁"
            revealReceiptLines(); // 항목들 위에서부터 한 줄씩
        }, 1700);
    }, 1800);
}

// ─── 영수증 항목을 위에서부터 한 줄씩 순서대로 표시 ───
function revealReceiptLines() {
    const rows = document.querySelectorAll('.receipt-row');
    rows.forEach((row, i) => {
        setTimeout(() => {
            row.classList.add('show');
            playPrintTick();
        }, i * 500);
    });
}

// ─── 업무 타이핑 미니게임 ──────────────────────────────
let typingIndex = 0;
let typingChar  = 0;

function openTyping() {
    if (state.locked) return;
    hideHint();
    state.typingOpen = true;
    typingIndex = 0;
    typingChar  = 0;
    typingPanel.classList.add('show');
    renderTypingWord();
}

function renderTypingWord() {
    const word = WORK_WORDS[typingIndex];
    typingProgressEl.textContent = `${typingIndex} / ${WORK_WORDS.length}`;

    let html = '';
    for (let i = 0; i < word.length; i++) {
        const cls = i < typingChar ? 'typed' : 'pending';
        html += `<span class="${cls}">${word[i]}</span>`;
    }
    typingWordEl.innerHTML = html;
}

function handleTypingKey(e) {
    if (e.key.length !== 1) return; // 글자 키만 처리 (Shift, Enter 등 제외)

    const word = WORK_WORDS[typingIndex];
    if (e.key.toUpperCase() === word[typingChar]) {
        e.preventDefault();
        playTypingClick();
        typingChar += 1;

        if (typingChar >= word.length) {
            typingIndex += 1;
            typingChar = 0;

            if (typingIndex >= WORK_WORDS.length) {
                finishWork();
                return;
            }
        }
        renderTypingWord();
    }
}

// ─── 업무 종료 → 퇴근 ──────────────────────────────────
function finishWork() {
    state.typingOpen = false;
    state.locked = true;
    typingPanel.classList.remove('show');

    fadeIn(() => {
        playSequence(playFootstep, 6, 90); // 타다다닥
        setTimeout(() => {
            loadScene('nightStreet');
            fadeOut();
            setTimeout(() => {
                showCaption(getCaption('nightStreet'), 3000);
                state.locked = false;
            }, 300);
        }, 700);
    });
}

// ─── 이벤트 ──────────────────────────────────────────
document.addEventListener('keydown', (e) => {
    if (e.key === ' ') e.preventDefault();
    state.keys[e.key] = true;

    if (audioCtx.state === 'suspended') audioCtx.resume();

    if (state.scene === 'title' && (e.key === 'Enter' || e.key === ' ')) {
        startGame();
        return;
    }

    if (state.typingOpen) {
        handleTypingKey(e);
        return;
    }

    if (e.key === ' ') {
        const sc = SCENES[state.scene];
        if (sc.static) {
            triggerHotspot(sc.hotspots[0]);
        } else if (state.activeHotspot) {
            triggerHotspot(state.activeHotspot);
        }
    }
});
document.addEventListener('keyup', (e) => {
    state.keys[e.key] = false;
});

// ─── 게임 시작 ────────────────────────────────────────
function startGame() {
    fadeIn(() => {
        titleScreen.style.display = 'none';
        gameScene.style.display = 'block';
        loadScene('monHome');
        fadeOut();
        setTimeout(() => {
            showCaption(getCaption('monHome'), 3000);
            scheduleCaption2('monHome');
        }, 400);
    });
}

requestAnimationFrame(gameLoop);