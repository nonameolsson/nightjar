// PROTOTYPE: draws the start page and one Article at a time from content.js, by the hash.
/* global document, window, navigator, location, history, addEventListener, requestAnimationFrame, setTimeout, getSelection, innerHeight, scrollY, scrollTo */
{
	const $ = (id) => document.getElementById(id);
	const { GROUPS, PAGES } = window;
	// the part of the night each group belongs to: you write in the evening, it builds at night, you look in the morning; the reference is the factory itself
	const SKY = {
		'get-started': 'evening',
		learn: 'night',
		'write-work': 'evening',
		build: 'night',
		'watch-the-builds': 'morning',
		'go-further': 'evening',
		configure: 'factory',
		reference: 'factory',
		help: 'morning'
	};
	const KIND = {
		bash: 'Shell',
		sh: 'Shell',
		json: 'JSON',
		js: 'JavaScript',
		ts: 'TypeScript',
		markdown: 'Markdown',
		yaml: 'YAML'
	};
	const link = (i) => `<a href="#docs-${i.folder}">${i.title}</a>`;
	const list = (g, tag = 'ul') =>
		`<${tag}>${g.items.map((i) => `<li><h3>${link(i)}</h3><p>${i.when}</p></li>`).join('')}</${tag}>`;
	const by = (id) => GROUPS.find((g) => g.id === id);

	$('g-get-started').innerHTML =
		`<div class="in"><h2>Get started</h2>${list(by('get-started'))}</div>`;
	$('g-learn').innerHTML =
		`<div class="in"><h2>Learn</h2><div class="line"><div class="track" aria-hidden="true"><i></i></div>${list(by('learn'), 'ol')}</div></div>`;
	$('signs').innerHTML = GROUPS.filter((g) => !['get-started', 'learn', 'help'].includes(g.id))
		.map(
			(g) =>
				`<section class="sign" id="g-${g.id}"><h2 class="sky" data-sky="${SKY[g.id]}">${g.name}</h2>${list(g)}</section>`
		)
		.join('');
	$('g-help').innerHTML = `<div class="in"><h2>Help</h2>${list(by('help'))}</div>`;
	// the bird is drawn once in the page, and moves between the start page and an Article's head
	const bird = document.querySelector('.scene > g');
	const nest = { home: document.querySelector('.scene'), page: $('perched') };

	$('nav').innerHTML = GROUPS.map(
		(g) =>
			`<details data-group="${g.id}"><summary>${g.name}</summary><ul>${g.items.map((i) => `<li>${link(i)}</li>`).join('')}</ul></details>`
	).join('');

	const shut = () => {
		document.body.classList.remove('open');
		$('menu').setAttribute('aria-expanded', 'false');
	};
	$('menu').addEventListener('click', () => {
		const open = document.body.classList.toggle('open');
		$('menu').setAttribute('aria-expanded', String(open));
		if (open) $('nav').querySelector('[aria-current], summary')?.focus();
	});
	addEventListener('keydown', (e) => {
		if (e.key === 'Escape' && document.body.classList.contains('open')) {
			shut();
			$('menu').focus();
		}
	});
	$('nav').addEventListener('click', (e) => {
		if (e.target.closest('a')) shut();
	});

	// a Copy button for each block of code that is a command or a file, not for printed output
	const copyable = () => {
		for (const code of $('article').querySelectorAll('pre > code')) {
			const box = document.createElement('div');
			const pre = code.parentElement;
			const one = !code.textContent.trim().includes('\n');
			box.className = one ? 'code one' : 'code';
			pre.replaceWith(box);
			box.append(pre);
			pre.tabIndex = 0;
			if (code.className === 'language-text') continue;
			box.dataset.kind = KIND[code.className.replace('language-', '')] ?? 'Text';
			const button = document.createElement('button');
			button.type = 'button';
			button.textContent = 'Copy';
			button.addEventListener('click', async () => {
				try {
					await navigator.clipboard.writeText(code.textContent);
					button.textContent = 'Copied';
				} catch {
					getSelection().selectAllChildren(code);
					button.textContent = 'Selected';
				}
				setTimeout(() => (button.textContent = 'Copy'), 1800);
			});
			box.append(button);
		}
		for (const table of $('article').querySelectorAll('table')) {
			const box = document.createElement('div');
			box.className = 'scroll';
			box.tabIndex = 0;
			box.role = 'region';
			box.ariaLabel = 'Table';
			table.replaceWith(box);
			box.append(table);
		}
	};

	// the headings beside the text, and the nightjar's eye that keeps pace with the reader
	let marks = [];
	const contents = (folder) => {
		marks = [...$('article').querySelectorAll('h2[id], h3[id]')];
		// a long reference lists its sections only
		if (marks.length > 40) marks = marks.filter((h) => h.tagName === 'H2');
		if (marks.length < 2) marks = [];
		$('toc').replaceChildren();
		if (marks.length > 0) {
			// built as nodes: a heading's words may hold <name>, which is text
			$('toc').innerHTML =
				'<p>On this page</p><div class="rail"><i aria-hidden="true"></i><ul></ul></div>';
			$('toc')
				.querySelector('ul')
				.append(
					...marks.map((h) => {
						const li = document.createElement('li');
						const a = document.createElement('a');
						li.className = h.tagName.toLowerCase();
						a.href = `#docs-${folder}--${h.id}`;
						a.textContent = h.getAttribute('aria-label') ?? h.textContent;
						li.append(a);
						return li;
					})
				);
		}
		pace();
	};
	let at = -1;
	const pace = (force) => {
		if (marks.length === 0) return;
		let now = marks.findLastIndex((h) => h.getBoundingClientRect().top < 140);
		if (innerHeight + scrollY > document.documentElement.scrollHeight - 120) now = marks.length - 1;
		now = Math.max(0, now);
		if (now === at && !force) return;
		at = now;
		const links = $('toc').querySelectorAll('a');
		links.forEach((a, i) => a.toggleAttribute('data-now', i === now));
		const here = links[now];
		if (here === undefined || here.offsetParent === null) return;
		$('toc').querySelector('i').style.transform = `translateY(${here.offsetTop + 15 - 11}px)`;
		const box = $('toc');
		const top = here.offsetTop;
		if (top < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 80)
			box.scrollTop = top - box.clientHeight / 2;
	};
	let ticking = false;
	addEventListener(
		'scroll',
		() => {
			if (ticking) return;
			ticking = true;
			requestAnimationFrame(() => {
				ticking = false;
				pace();
			});
		},
		{ passive: true }
	);
	addEventListener('resize', () => pace(true));

	let shown = null;
	const show = (first) => {
		if (location.hash === '#main') return;
		const [, folder = '', anchor = ''] = /^#docs-(.+?)(?:--(.*))?$/.exec(location.hash) ?? [];
		const page = Object.hasOwn(PAGES, folder) ? PAGES[folder] : undefined;
		const fresh = shown !== folder;
		shown = folder;
		if (page === undefined) {
			$('home').hidden = false;
			$('page').hidden = true;
			nest.home.append(bird);
			$('top').dataset.sky = 'evening';
			document.title = 'Nightjar docs prototype';
			document.body.classList.remove('reading');
			const group = /^#docs--(.+)$/.exec(location.hash)?.[1];
			if (group !== undefined) $(`g-${group}`)?.scrollIntoView();
			else if (!first) scrollTo(0, 0);
			return;
		}
		if (fresh) {
			at = -1;
			$('home').hidden = true;
			$('page').hidden = false;
			nest.page.append(bird);
			document.body.classList.add('reading');
			const sky = SKY[page.group];
			$('top').dataset.sky = sky;
			$('head').dataset.sky = sky;
			$('title').innerHTML = page.title;
			$('lead').innerHTML = page.lead;
			$('lead').hidden = page.lead === '';
			$('group').textContent = by(page.group).name;
			$('group').href = `#docs--${page.group}`;
			$('article').innerHTML = `${page.body}<footer class="foot">${page.foot}</footer>`;
			document.title = `${$('title').textContent} · Nightjar docs`;
			copyable();
			for (const d of $('nav').querySelectorAll('details')) d.open = d.dataset.group === page.group;
			for (const a of $('nav').querySelectorAll('a')) {
				if (a.hash === `#docs-${folder}`) a.setAttribute('aria-current', 'page');
				else a.removeAttribute('aria-current');
			}
			contents(folder);
			if (!first) $('title').focus({ preventScroll: true });
		}
		const target = anchor === '' ? null : $(anchor);
		if (target !== null) target.scrollIntoView();
		else scrollTo(0, 0);
		// the open Article in view in the sidebar
		const now = $('nav').querySelector('[aria-current]');
		if (now !== null && now.offsetParent !== null) {
			const side = $('side');
			if (now.offsetTop > side.scrollTop + side.clientHeight - 60 || now.offsetTop < side.scrollTop)
				side.scrollTop = now.offsetTop - side.clientHeight / 2;
		}
		pace(true);
	};
	addEventListener('hashchange', () => show(false));
	history.scrollRestoration = 'manual';
	show(true);
}
