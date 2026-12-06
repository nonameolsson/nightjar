const scroller = document.getElementById('scroll') as HTMLElement;
const flow = matchMedia('(max-height: 480px), (max-width: 400px)');
const place = () => {
	scroller.tabIndex = flow.matches ? -1 : 0;
};
place();
flow.addEventListener('change', place);
// a copy button puts its command on the clipboard
document.addEventListener('click', (e) => {
	const target = e.target as Element | null;
	const button = target && target.closest ? target.closest<HTMLElement>('button[data-copy]') : null;
	if (!button) return;
	try {
		void navigator.clipboard.writeText(button.dataset.copy as string).then(() => {
			const was = button.textContent;
			button.textContent = 'copied';
			setTimeout(() => {
				button.textContent = was;
			}, 1500);
		});
	} catch {}
});
