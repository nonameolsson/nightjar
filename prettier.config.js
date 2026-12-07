export default {
	useTabs: true,
	singleQuote: true,
	trailingComma: 'none',
	printWidth: 100,
	overrides: [
		{
			// an `html` template is the exact markup the page sends (src/html.ts), never reformatted as HTML
			files: '*.ts',
			options: { embeddedLanguageFormatting: 'off' }
		}
	]
};
