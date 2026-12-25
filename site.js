'use strict';
const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];

function showCredits({ authors = [], affiliations = [], eyebrow } = {}) {
  if (eyebrow !== undefined) $('#eyebrow').textContent = eyebrow;
  const listed = authors.filter(person => person.name?.trim());
  if (!listed.length) return;

  const add = (parent, tag, text = '') => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  listed.forEach(person => {
    const linked = /^https?:\/\//i.test(person.url);
    const el = add($('#names'), linked ? 'a' : 'span', person.name);
    if (linked) {
      el.href = person.url;
      el.target = '_blank';
      el.rel = 'noopener';
    }
    const refs = (person.affiliations || []).filter(n => affiliations[n-1]);
    add(el, 'sup', refs.join(',') + (person.equal ? '*' : '') + (person.corresponding ? '†' : ''));
  });
  affiliations.forEach((name, index) => {
    if (!name) return;
    const item = add($('#affiliations'), 'span');
    add(item, 'sup', index+1);
    item.append(name);
  });
  const notes = [];
  if (listed.some(person => person.equal)) notes.push('* Equal contribution');
  if (listed.some(person => person.corresponding)) notes.push('† Corresponding author');
  $('#roles').textContent = notes.join('  ');
  $('#credits').hidden = false;
}
showCredits(window.credits);

function setMenu(open) {
  $('.menu-toggle').setAttribute('aria-expanded', String(open));
  $('.menu-toggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  $('#menu').classList.toggle('open', open);
}
$('.menu-toggle').onclick = () => setMenu(!$('#menu').classList.contains('open'));
document.addEventListener('click', e => {
  if (!e.target.closest('.menu-toggle') && $('#menu').classList.contains('open')) setMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && $('#menu').classList.contains('open')) {
    setMenu(false);
    $('.menu-toggle').focus();
  }
});

// Source photos from the supplementary task panels. Anchor each on the robot.
// Fields: file, caption, horizontal subject position, top offset, mobile focus.
const scenes = [
  ['t3_1', 'Leaving the table',    47,   5, 44],
  ['t1_3', 'Pulling out a chair',  49,   1, 48],
  ['t2_2', 'Picking up the paper', 48,   0, 52],
  ['t4_1', 'Opening the door',     36,12.5, 45],
  ['t5_3', 'Moving the board',     78,   0, 83]
];
const slideDuration = 6000;
const progress = $('.track i');
const photos = [$('.scene')];
let current = 0;
let slideTimer;

function photoAt(index) {
  if (photos[index]) return photos[index];
  const [name, , subject, top, mobile] = scenes[index];
  const photo = new Image();
  photo.alt = '';
  photo.className = 'scene';
  photo.decoding = 'async';
  photo.fetchPriority = 'low';
  photo.style.cssText = '--subject:'+subject+'%;--top:'+top+'%;--mobile:'+mobile+'%';
  photo.src = 'assets/media/' + name + '.png';
  $('.scenes').append(photo);
  photos[index] = photo;
  return photo;
}

function scheduleNextPhoto() {
  clearTimeout(slideTimer);
  progress.style.transition = 'none';
  progress.style.transform = 'scaleX(' + current / scenes.length + ')';
  // Commit the starting position before advancing this segment.
  progress.getBoundingClientRect();
  progress.style.transition = 'transform ' + slideDuration + 'ms linear';
  progress.style.transform = 'scaleX(' + (current + 1) / scenes.length + ')';
  slideTimer = setTimeout(() => setPhoto(1), slideDuration);
}

function setPhoto(step) {
  current = (current + step + scenes.length) % scenes.length;
  const next = photoAt(current);
  // Retain the current image during a slow download, including on reverse navigation.
  const reveal = () => {
    if (photos[current] !== next) return;
    $('.scene.active').classList.remove('active');
    next.classList.add('active');
    $('#scene-num').textContent = String(current + 1).padStart(2, '0');
    $('.scene-title').textContent = scenes[current][1];
  };
  if (next.naturalWidth) reveal();
  else next.addEventListener('load', reveal, {once:true});
  scheduleNextPhoto();
  photoAt((current + 1) % scenes.length);
}

$$('[data-scene]').forEach(button => button.onclick = () => setPhoto(Number(button.dataset.scene)));
photoAt(1);
photoAt(scenes.length - 1);
scheduleNextPhoto();

function allowSwipe(area, update) {
  let start;
  area.addEventListener('touchstart', event => {
    start = event.touches.length === 1 ? event.touches[0] : null;
  }, {passive:true});
  area.addEventListener('touchend', event => {
    if (!start) return;
    const dx = event.changedTouches[0].clientX - start.clientX;
    const dy = event.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)*1.6) update(dx<0 ? 1 : -1);
    start = null;
  }, {passive:true});
}
allowSwipe($('.hero'), setPhoto);

// Keep the primary MP4 for downloads and try the alternate encode on failure.
const film = $('#demo-player');
const cover = $('.film');
const options = $('#demo-options');
const demoCount = $('#demo-count');
const mediaError = $('#demo-error');
const playlist = (window.demos || []).filter(item => item.file?.trim());
const mediaURL = name => 'assets/media/' + encodeURIComponent(name);
let activeDemo = -1;
let sources = [];
let sourceIndex = 0;
let playRequested = false;
let loadId = 0;
let startTimeout;

// The three cards share one player. Only the selected video loads or plays.
const demoStage = $('#demo-stage');
const player = film.closest('.player');
const initialCard = $('.demo-card');
const formatDuration = duration => {
  const seconds = Math.floor(duration);
  return [Math.floor(seconds / 60),seconds % 60].map(n => String(n).padStart(2, '0')).join(':');
};
function makeCard(item,index) {
  // Clone the empty card only, never a playing video.
  const card = index ? initialCard.cloneNode(true) : initialCard;
  const title = item.title || 'Demo ' + (index + 1);
  card.querySelector('.demo-title').textContent = title;
  card.querySelector('.demo-title').removeAttribute('id');
  card.querySelector('.demo-time').textContent = item.duration ? formatDuration(item.duration) : '';
  const image = card.querySelector('.demo-poster');
  if (item.poster) image.src = mediaURL(item.poster);
  else image.removeAttribute('src');
  card.style.setProperty('--subject-x', item.focus || '50%');
  if (item.mobileFocus) card.style.setProperty('--mobile-x', item.mobileFocus);
  const pick = card.querySelector('.demo-pick');
  pick.setAttribute('aria-label','Select ' + title);
  pick.addEventListener('click', () => {
    const isKeyboard = pick.matches(':focus-visible');
    moveDemo(index - activeDemo);
    if (isKeyboard) (cover.hidden ? film : cover).focus({preventScroll:true});
  });
  if (index) demoStage.append(card);
  return card;
}
player.remove();
const cards = playlist.map(makeCard);
if (!cards.length) initialCard.querySelector('.demo-media').append(player);

function placeCards(index) {
  const count = cards.length;
  const left = (index + count - 1) % count;
  const right = (index + 1) % count;
  $('#demo-label')?.removeAttribute('id');
  demoStage.querySelector('[inert]')?.remove();
  cards.forEach((card,i) => {
    const position = i === index ? 'center' : i === right ? 'right' : i === left ? 'left' : 'away';
    const previous = card.dataset.position;
    const wraps = (previous === 'left' && position === 'right') || (previous === 'right' && position === 'left');
    // Hold the old edge behind the departing player while its preview wraps around.
    if (wraps && card.animate && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      const edge = card.cloneNode(true);
      edge.inert = true;
      edge.classList.remove('from-center');
      edge.querySelector('button').remove();
      demoStage.prepend(edge);
      edge.animate([{opacity:1}, {opacity:0}], 300).onfinish = () => edge.remove();
    }
    card.classList.toggle('from-center', previous === 'center' && i !== index);
    card.dataset.position = position;
    card.querySelector('.demo-pick').hidden = i === index;
    if (i === index) {
      card.querySelector('.demo-title').id = 'demo-label';
      card.querySelector('.demo-media').append(player);
    }
  });
}

function loadVideo() {
  ++loadId;
  clearTimeout(startTimeout);
  mediaError.hidden = true;
  film.preload = 'metadata';
  film.src = mediaURL(sources[sourceIndex]);
  film.load();
}

function tryAnotherSource() {
  clearTimeout(startTimeout);
  const resume = playRequested;
  if (sourceIndex + 1 < sources.length) {
    const position = film.currentTime;
    sourceIndex++;
    loadVideo();
    if (position > 0) film.currentTime = position;
    if (resume) playDemo();
    return;
  }
  playRequested = false;
  mediaError.hidden = false;
  film.controls = true;
  cover.hidden = true;
}

async function playDemo() {
  if (film.error || !mediaError.hidden) {
    sourceIndex = 0;
    loadVideo();
  }
  const id = loadId;
  playRequested = true;
  cover.hidden = true;
  film.controls = true;
  clearTimeout(startTimeout);
  // A stalled decoder can leave play() pending without ever emitting an error.
  startTimeout = setTimeout(() => {
    if (id === loadId && playRequested && film.readyState < 2) tryAnotherSource();
  }, 10000);
  try {
    await film.play();
  } catch (error) {
    if (id !== loadId || error.name === 'AbortError') return;
    if (error.name === 'NotAllowedError') {
      // Some embedded browsers require a tap directly on the player.
      clearTimeout(startTimeout);
      playRequested = false;
      cover.hidden = false;
      film.controls = false;
    } else if (mediaError.hidden) {
      tryAnotherSource();
    }
  }
}

function selectDemo(index) {
  if (activeDemo === index) return;
  activeDemo = index;
  const item = playlist[index];
  const title = item.title || 'Demo ' + (index+1);
  playRequested = false;
  film.pause();
  sources = [item.file, item.fallback].filter(name => name?.trim());
  if (sources.length > 1 && /\.mp4$/i.test(item.file) &&
      !film.canPlayType('video/mp4; codecs="avc1.640028"')) sources.reverse();
  sourceIndex = 0;
  mediaError.querySelector('a').href = mediaURL(item.file);
  placeCards(index);
  $('#demo-current').textContent = title + ', ' + (index + 1) + ' of ' + playlist.length;
  demoCount.querySelector('b').textContent = String(index + 1).padStart(2, '0');
  demoCount.querySelector('span').textContent = String(playlist.length).padStart(2, '0');
  demoCount.style.setProperty('--progress', (index + 1) / playlist.length);
  film.setAttribute('aria-label', title);
  cover.setAttribute('aria-label', 'Play ' + title);
  if (item.poster) film.poster = mediaURL(item.poster);
  else film.removeAttribute('poster');
  cover.hidden = false;
  film.controls = false;
  loadVideo();
}

function moveDemo(delta) {
  if (playlist.length < 2) return;
  const keepPlaying = !film.paused && !film.ended && !film.error;
  selectDemo((activeDemo + delta + playlist.length) % playlist.length);
  if (keepPlaying) playDemo();
}
$('#demo-prev').onclick = () => moveDemo(-1);
$('#demo-next').onclick = () => moveDemo(1);
// Scope shortcuts to the navigation so the video's own seek keys still work.
$('.demo-carousel').addEventListener('keydown', event => {
  if (event.target.closest('video')) return;
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  event.preventDefault();
  if (event.repeat) return;
  moveDemo(event.key === 'ArrowLeft' ? -1 : 1);
  if (event.target === cover) cover.focus({preventScroll:true});
});

film.addEventListener('loadedmetadata', () => {
  if (!Number.isFinite(film.duration)) return;
  if (cards[activeDemo]) cards[activeDemo].querySelector('.demo-time').textContent = formatDuration(film.duration);
});
film.addEventListener('error', () => {
  if (film.error && mediaError.hidden) tryAnotherSource();
});
film.addEventListener('playing', () => {
  clearTimeout(startTimeout);
  playRequested = true;
  mediaError.hidden = true;
  cover.hidden = true;
  film.controls = true;
});
film.addEventListener('pause', () => {
  if (!film.error && film.paused) {
    playRequested = false;
    clearTimeout(startTimeout);
  }
});
cover.onclick = () => {
  playDemo();
  film.focus({preventScroll:true});
};
$('#demo-retry').onclick = playDemo;
// Keep the normal anchor jump and start playback within the original user gesture.
$('.actions a[href="#demos"]').addEventListener('click', event => {
  if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) playDemo();
});
if (playlist.length) {
  options.hidden = demoCount.hidden = playlist.length === 1;
  demoStage.dataset.count = playlist.length;
  const longest = playlist.reduce((best, item, i) =>
    (item.duration || 0) > (playlist[best].duration || 0) ? i : best, 0);
  selectDemo(longest);
  allowSwipe(cover, moveDemo);
  requestAnimationFrame(() => requestAnimationFrame(() => demoStage.classList.add('ready')));
}

const viewer = $('#figure-viewer');
$('#framework .open-figure').onclick = () => {
  const image = $('#framework img');
  if (!viewer.showModal) return window.open(image.src,'_blank','noopener');
  const copy = image.cloneNode();
  copy.loading = 'eager';
  $('#figure-stage').replaceChildren(copy);
  viewer.showModal();
};
viewer.addEventListener('click', () => viewer.close());

function choices(id, change) {
  const buttons = $$(id+' button');
  buttons.forEach((button,index) => {
    button.onclick = () => {
      buttons.forEach((el,i) => el.setAttribute('aria-pressed', String(i===index)));
      change(index,button);
    };
  });
}
const phases = ['approach', 'grasp', 'release'];
const views = ['egocentric', 'smplx', 'skeleton', 'wb_ik_robot'];
choices('#phases', index => {
  const phase = phases[index];
  $$('#views img').forEach((img,i) => {
    img.src = 'assets/motion/' + views[i] + '_' + phase + '.webp';
    img.alt = img.nextElementSibling.textContent + ' · ' + phase;
  });
});

const stages = [
  ['Walk toward the chair.', 'Stand behind the chair.', 'Grip the backrest and pull.', 'Release the chair and stand upright.'],
  ['Pick up the bottle.', 'Pick up the paper ball with the free hand.', 'Turn toward the bin.', 'Throw the paper while holding the bottle.'],
  ['Leave the table with the bottle.', 'Walk toward the bin.', 'Lower the bottle over the bin.', 'Release the bottle into the bin.'],
  ['Press the handle and open the door.', 'Walk to the table.', 'Lift the remote from its box.', 'Return the remote to the box.'],
  ['Approach the board.', 'Grasp the edge of the board.', 'Step sideways and pull.', 'Leave the board in its new position.']
];
// Rows alternate robot-only and Hi-H2H for each backbone.
// Each entry is the number of successes in 10 trials. Columns follow task order.
const successes = [
  [[4,5,6,6,4], [10,8,10,9,5], [4,5,3,4,1], [9,7,8,8,6]],
  [[6,5,6,6,3], [10,7,9,10,7], [7,4,4,7,3], [10,7,9,10,6]]
];
// A single task selection applies to both backbones and both environments.
const filter = $('.score-filter');
const metric = $('#metric');
const menu = $('#metric-options');
const metrics = [...menu.children];
let selected = 0;
let highlighted = 0;
let search = '';
let searchTimer;

function highlight(index) {
  metrics[highlighted].classList.remove('highlighted');
  highlighted = index;
  const item = metrics[index];
  item.classList.add('highlighted');
  menu.setAttribute('aria-activedescendant', item.id);
  if (item.offsetTop < menu.scrollTop) menu.scrollTop = item.offsetTop;
  else if (item.offsetTop + item.offsetHeight > menu.scrollTop + menu.clientHeight)
    menu.scrollTop = item.offsetTop + item.offsetHeight - menu.clientHeight;
}

function positionMenu() {
  if (menu.hidden) return;
  const rect = metric.getBoundingClientRect();
  const below = window.innerHeight - rect.bottom - 20;
  const above = rect.top - 20;
  const openUp = below < menu.scrollHeight + 2 && above > below;
  menu.classList.toggle('above', openUp);
  menu.style.maxHeight = Math.max(48, openUp ? above : below) + 'px';
}

function openMenu() {
  metric.setAttribute('aria-expanded','true');
  menu.hidden = false;
  positionMenu();
  highlight(selected);
  menu.focus({preventScroll:true});
}
function closeMenu(restoreFocus = true) {
  if (menu.hidden) return;
  menu.hidden = true;
  metric.setAttribute('aria-expanded','false');
  search = '';
  if (restoreFocus) metric.focus({preventScroll:true});
}
function selectMetric(index) {
  metrics[selected].setAttribute('aria-selected','false');
  selected = index;
  metrics[index].setAttribute('aria-selected','true');
  metric.querySelector('span').textContent = metrics[index].textContent.trim();
  updateScores();
  closeMenu();
}
metric.onclick = () => menu.hidden ? openMenu() : closeMenu();
menu.addEventListener('pointermove', event => {
  const item = event.target.closest('[role=option]');
  if (item && event.pointerType !== 'touch') highlight(metrics.indexOf(item));
});
menu.addEventListener('click', event => {
  const item = event.target.closest('[role=option]');
  if (item) selectMetric(metrics.indexOf(item));
});
filter.addEventListener('keydown', event => {
  const { key } = event;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  if (key === 'Tab') { closeMenu(); return; }
  if (key === 'Escape') { closeMenu(); return; }
  if (key === 'Enter' || key === ' ') {
    if (menu.hidden) return; // The button handles its own activation.
    event.preventDefault();
    selectMetric(highlighted);
    return;
  }
  if (['ArrowDown','ArrowUp','Home','End'].includes(key)) {
    event.preventDefault();
    if (menu.hidden) openMenu();
    if (key === 'Home') highlight(0);
    if (key === 'End') highlight(metrics.length - 1);
    if (key === 'ArrowDown') highlight(Math.min(highlighted + 1, metrics.length - 1));
    if (key === 'ArrowUp') highlight(Math.max(highlighted - 1, 0));
  } else if (/^[a-z]$/i.test(key)) {
    event.preventDefault();
    if (menu.hidden) openMenu();
    clearTimeout(searchTimer);
    search += key.toLowerCase();
    searchTimer = setTimeout(() => { search = ''; }, 600);
    const index = metrics.findIndex(item => item.textContent.trim().toLowerCase().startsWith(search));
    if (index >= 0) highlight(index);
  }
});
function dismissOutside(event) {
  if (!filter.contains(event.target)) closeMenu(false);
}
document.addEventListener('pointerdown', dismissOutside);
document.addEventListener('focusin', dismissOutside);
window.addEventListener('resize', positionMenu);
window.addEventListener('scroll', positionMenu, {passive:true});

let environment = 0;
const taskList = $('#task-list');
const taskDetail = $('#task-detail');
const allTasks = $('#all-tasks');
const thumbnails = $$('#task-list img');
const coverImages = thumbnails.map(img => img.getAttribute('src'));

function chooseTask(index) {
  selectMetric(index);
  metric.focus({preventScroll:true});
  if (metric.getBoundingClientRect().top < 0) metric.scrollIntoView({block:'start'});
}
thumbnails.forEach((img,i) => img.closest('button').onclick = () => chooseTask(i+1));
allTasks.onclick = () => chooseTask(0);

function showTasks() {
  const prefix = 'assets/tasks/' + (environment ? 'sim' : 'real') + '-t';
  taskList.hidden = selected !== 0;
  taskDetail.hidden = allTasks.hidden = selected === 0;
  if (selected) {
    taskDetail.replaceChildren(...stages[selected-1].map((description,i) => {
      const item = document.createElement('li');
      const img = new Image(1280,720);
      img.alt = '';
      img.src = prefix + selected + '_' + (i+1) + '.webp';
      const label = document.createElement('span');
      label.textContent = description;
      item.append(img,label);
      return item;
    }));
  } else {
    thumbnails.forEach((img,i) => {
      const path = environment ? coverImages[i].replace('real-t','sim-t') : coverImages[i];
      if (img.getAttribute('src') !== path) img.src = path;
    });
  }
}
function updateScores() {
  showTasks();
  $$('.charts .bar').forEach((bar,i) => {
    const counts = successes[environment][i];
    const percent = selected ? counts[selected-1]*10 : counts.reduce((a,b)=>a+b,0)*2;
    bar.querySelector('i').style.setProperty('--n',percent+'%');
    bar.querySelector('b').textContent = percent+'%';
  });
  $('#trials').textContent = selected
    ? '10 trials per policy on this task in each environment.'
    : '10 trials per task, 50 per policy in each environment.';
}
choices('#results-mode', index => {environment = index; updateScores()});
updateScores();

// Rows are ordered by motion, then columns by appearance.
const relevanceScores = [[60,22,28,0],[66,32,36,4]];
choices('#relevance-mode',index=>{
  $$('.relevance-example strong').forEach((el,i)=>el.textContent = relevanceScores[index][i] + '%');
});

// Body joint MAE and wrist/ankle position error relative to robot-only.
const errorReductions = [[5.21,6.51,14.45,18.03,13.61],[2.89,4.58,13.98,18.59,13.05]];
choices('#error-mode',index=>{
  $$('.error-bars .bar').forEach((bar,i)=>{
    const value=errorReductions[index][i];
    bar.querySelector('i').style.setProperty('--n', (value/20)*100 + '%');
    bar.querySelector('b').textContent = value.toFixed(2) + '%';
  });
});

// The visible entry is also the source for the clipboard, including its line breaks.
const copyBibtex = $('#copy-bibtex');
if (copyBibtex) {
  const entry = $('#bibtex');
  const label = copyBibtex.querySelector('span');
  const idleLabel = label.textContent;
  let resetCopy;
  copyBibtex.hidden = false;
  copyBibtex.addEventListener('click', async () => {
    clearTimeout(resetCopy);
    try {
      await navigator.clipboard.writeText(entry.textContent);
      copyBibtex.toggleAttribute('data-copied', true);
      label.textContent = 'Copied';
    } catch {
      // Local previews and browsers with clipboard restrictions can still copy the selection.
      const selection = window.getSelection();
      selection.selectAllChildren(entry);
      copyBibtex.removeAttribute('data-copied');
      label.textContent = 'Text selected';
    }
    resetCopy = setTimeout(() => {
      label.textContent = idleLabel;
      copyBibtex.removeAttribute('data-copied');
    }, 2000);
  });
}
