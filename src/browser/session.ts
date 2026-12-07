{
	// what each event brings, as sessionUpdate in src/ui.ts sends it
	type SessionEvent = { head: string; items: string; next: number; done: boolean };
	const panels = document.getElementById('panels') as HTMLElement;
	const scroller = document.getElementById('scroll') as HTMLElement;
	const head = document.getElementById('session-head') as HTMLElement;
	const log = document.getElementById('log') as HTMLElement;
	const none = document.getElementById('none') as HTMLElement;
	let shown = head.innerHTML;
	let next = Number(panels.dataset.from);
	let ended = false;
	// the box that scrolls: the region, or the page itself where the region does not (a short or narrow window)
	const box = () =>
		scroller.scrollHeight > scroller.clientHeight
			? scroller
			: (document.scrollingElement as Element);
	const atEnd = () => {
		const b = box();
		return b.scrollHeight - b.scrollTop - b.clientHeight < 48;
	};
	const toEnd = () => {
		const b = box();
		b.scrollTop = b.scrollHeight;
	};
	if (next > 0) toEnd();
	// a fold's count of its calls, as the server's tallyHtml writes it
	const tally = (fold: Element) => {
		const counts = new Map<string, number>();
		for (const call of fold.querySelectorAll<HTMLElement>('li.call'))
			counts.set(call.dataset.tool as string, (counts.get(call.dataset.tool as string) || 0) + 1);
		let n = 0;
		const each: string[] = [];
		for (const [name, c] of counts) {
			n += c;
			each.push(c === 1 ? name : name + ' ×' + String(c));
		}
		const summary = fold.querySelector('summary') as HTMLElement;
		const failed = fold.querySelectorAll('li.out.failed').length;
		summary.textContent =
			n === 0 ? 'Output' : String(n) + ' tool ' + (n === 1 ? 'call' : 'calls') + ' ';
		if (n > 0) {
			const small = document.createElement('small');
			small.textContent = each.join(', ');
			summary.append(small);
		}
		if (failed > 0) {
			const em = document.createElement('em');
			em.textContent = String(failed) + ' failed';
			summary.append(' ', em);
		}
	};
	// a Passage's mark, as the server's passageMark gives it
	const mark = (passage: Element) => {
		passage.classList.toggle('failed', passage.querySelector('li.out.failed') !== null);
		passage.classList.toggle(
			'changed',
			!passage.classList.contains('failed') && passage.querySelector('li.call.change') !== null
		);
	};
	// Tool calls that came before the Coding agent next spoke belong to the Passage already on the page
	const join = (before: Element | null) => {
		const cont = before ? before.nextElementSibling : null;
		if (!before || !cont || !cont.classList.contains('cont')) return;
		const work = cont.querySelector('details.calls') as Element;
		const into = before.querySelector('details.calls');
		if (into) {
			(into.querySelector('ol') as Element).append(
				...(work.querySelector('ol') as Element).children
			);
			tally(into);
		} else before.append(work);
		cont.remove();
		mark(before);
	};
	const follow = () => {
		const source = new EventSource((panels.dataset.events as string) + '?from=' + String(next));
		source.onmessage = (e) => {
			const got = JSON.parse(e.data as string) as SessionEvent;
			const stay = atEnd();
			if (got.head !== shown) {
				head.innerHTML = got.head;
				shown = got.head;
			}
			if (got.items !== '') {
				const before = log.lastElementChild;
				log.insertAdjacentHTML('beforeend', got.items);
				join(before);
			}
			next = got.next;
			none.hidden = log.children.length > 0;
			if (stay) toEnd();
			if (got.done) {
				ended = true;
				log.classList.remove('live');
				source.close();
			}
		};
		// a dropped stream is asked for again from the line the page has reached, never from the one it was drawn with
		source.onerror = () => {
			source.close();
			if (!ended) setTimeout(follow, 1000);
		};
	};
	follow();
}
