// Przenosi Regulamin i Politykę prywatności do DatoCMS: zakłada model
// „Strona prawna” (legal_page) i dwa rekordy z obecną treścią stron
// (scripts/strony-prawne.json — to samo, co dziś widać na nataliafigas.pl).
//
// Uruchomienie (z katalogu projektu, token CMA w .env):
//   node --env-file=.env scripts/datocms-strony-prawne.mjs           ← tylko podgląd, nic nie zmienia
//   node --env-file=.env scripts/datocms-strony-prawne.mjs --zapisz  ← zakłada model i rekordy
//
// Skrypt można uruchamiać wielokrotnie: istniejącego modelu, pól ani rekordów
// nie dubluje i nie nadpisuje treści poprawionych już w CMS-ie.
/* global console, process, URL */
import { readFile } from 'node:fs/promises';
import { buildClient } from '@datocms/cma-client-node';

const APPLY = process.argv.includes('--zapisz');
const token = process.env.DATOCMS_CMA_TOKEN;
if (!token) {
	console.error('Brak DATOCMS_CMA_TOKEN w .env (DatoCMS → Settings → API tokens, token z pełnym dostępem).');
	process.exit(1);
}
const client = buildClient({ apiToken: token });
const pages = JSON.parse(await readFile(new URL('./strony-prawne.json', import.meta.url), 'utf8'));

const MODEL = {
	name: 'Strona prawna',
	api_key: 'legal_page',
	singleton: false,
	sortable: false,
	draft_mode_active: false,
	collection_appearance: 'table',
	hint: 'Regulamin i Polityka prywatności. Zmiany widać na stronie po kilku minutach od zapisania.',
};

const FIELDS = [
	{
		label: 'Tytuł',
		api_key: 'title',
		field_type: 'string',
		hint: 'Nazwa w karcie przeglądarki i w Google, np. „Regulamin”.',
		validators: { required: {} },
		appearance: { editor: 'single_line', addons: [], parameters: { heading: true } },
	},
	{
		label: 'Adres (slug)',
		api_key: 'slug',
		field_type: 'slug',
		hint: 'Nie zmieniaj — strona szuka treści po tym adresie (regulamin, polityka-prywatnosci).',
		validators: { required: {}, unique: {}, slug_format: { predefined_pattern: 'webpage_slug' } },
		appearance: { editor: 'slug', addons: [], parameters: { url_prefix: 'https://nataliafigas.pl/' } },
	},
	{
		label: 'Nagłówek na stronie',
		api_key: 'heading',
		field_type: 'string',
		hint: 'Duży napis nad treścią. Puste = Tytuł.',
		validators: {},
		appearance: { editor: 'single_line', addons: [], parameters: { heading: false } },
	},
	{
		label: 'Opis dla Google',
		api_key: 'meta_description',
		field_type: 'string',
		hint: 'Jedno zdanie (do ok. 160 znaków) — pokazuje się w wynikach wyszukiwania.',
		validators: { length: { max: 200 } },
		appearance: { editor: 'single_line', addons: [], parameters: { heading: false } },
	},
	{
		label: 'Treść',
		api_key: 'content',
		field_type: 'text',
		hint: 'Śródtytuły ustaw jako „Heading 2”, podpunkty jako listę numerowaną. Na dole zaktualizuj datę ostatniej zmiany.',
		validators: { required: {} },
		appearance: {
			editor: 'wysiwyg',
			addons: [],
			parameters: {
				toolbar: ['format', 'bold', 'italic', 'ordered_list', 'unordered_list', 'link', 'undo', 'redo', 'show_source', 'fullscreen'],
			},
		},
	},
];

const log = (msg) => console.log(`${msg}${APPLY ? '' : ' — do zrobienia (uruchom z --zapisz)'}`);

// --- 1. model
let model = (await client.itemTypes.list()).find((t) => t.api_key === MODEL.api_key);
if (model) {
	console.log(`✓ model „${model.name}” (${model.api_key}) już jest`);
} else {
	log(`+ model „${MODEL.name}” (${MODEL.api_key})`);
	if (APPLY) model = await client.itemTypes.create(MODEL);
}

// --- 2. pola
if (model) {
	const existing = await client.fields.list(model.id);
	for (const spec of FIELDS) {
		const found = existing.find((f) => f.api_key === spec.api_key);
		if (found) {
			console.log(`  ✓ pole ${spec.api_key}`);
			continue;
		}
		log(`  + pole ${spec.api_key} („${spec.label}”)`);
		if (!APPLY) continue;
		const data = { ...spec, validators: { ...spec.validators } };
		if (spec.field_type === 'slug') {
			// slug podpowiadany z tytułu
			const titleField = existing.find((f) => f.api_key === 'title');
			if (titleField) data.validators.slug_title_field = { title_field_id: titleField.id };
		}
		const created = await client.fields.create(model.id, data);
		existing.push(created);
		if (spec.api_key === 'title') {
			await client.itemTypes.update(model.id, { title_field: { type: 'field', id: created.id } });
		}
	}
}

// --- 3. rekordy
if (model) {
	const records = await client.items.list({ filter: { type: model.api_key }, page: { limit: 100 } });
	for (const [slug, page] of Object.entries(pages)) {
		if (records.some((r) => r.slug === slug)) {
			console.log(`  ✓ rekord „${page.title}” (/${slug}) już jest — treści nie ruszam`);
			continue;
		}
		log(`  + rekord „${page.title}” (/${slug}, ${page.content.length} znaków)`);
		if (!APPLY) continue;
		await client.items.create({
			item_type: { type: 'item_type', id: model.id },
			title: page.title,
			slug,
			heading: page.heading,
			meta_description: page.description,
			content: page.content,
		});
	}
} else {
	for (const [slug, page] of Object.entries(pages)) log(`  + rekord „${page.title}” (/${slug})`);
}

// --- 4. menu w panelu DatoCMS (jeśli projekt ma własne menu)
if (model && APPLY) {
	const menu = await client.menuItems.list();
	if (menu.length && !menu.some((m) => m.item_type?.id === model.id)) {
		await client.menuItems.create({ label: 'Strony prawne', item_type: { type: 'item_type', id: model.id } });
		console.log('  + pozycja „Strony prawne” w menu panelu');
	}
}

console.log(APPLY ? '\nGotowe. Netlify przebuduje stronę po zapisaniu rekordów.' : '\nPodgląd — nic nie zostało zmienione.');
