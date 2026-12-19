import { afterEach, expect, test, vi } from 'vitest';
import { flushSync } from 'svelte';
import { createClassComponent } from 'svelte/legacy';
import RecordingSelection from '../src/lib/components/RecordingSelection.svelte';
import { collectRecordingNames } from '../src/lib/recordingSelection';
import Review from '../src/routes/detections/+page.svelte';
import Library from '../src/routes/recordings/+page.svelte';
import { auth } from '../src/lib/stores';
import { detections, media, species, type Detection } from '../src/lib/api';


let component: ReturnType<typeof createClassComponent> | undefined;
afterEach(() => {
	component?.$destroy();
	component = undefined;
	auth.logout();
	document.body.innerHTML = '';
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

function button(text: string) {
	return [...document.querySelectorAll('button')].find(el => el.textContent?.includes(text))!;
}

test('select all includes unloaded matches and cancellation preserves selection', async () => {
	const filters = { date: '2026-01-01', species: 'Test', new_on_date: true };
	vi.spyOn(detections, 'list').mockResolvedValueOnce({
		total: 3, detections: [{ File_Name: 'b' }, { File_Name: 'c' }]
	} as Awaited<ReturnType<typeof detections.list>>);
	vi.spyOn(detections, 'delete').mockResolvedValue({});
	const onDeleted = vi.fn();
	const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
	component = createClassComponent({
		component: RecordingSelection, target: document.body, props: {
			selected: new Set<string>(), total: 3, onDeleted, requireAuth: async () => true,
			getAll: () => collectRecordingNames([{ File_Name: 'a' }], 3, filters)
		}
	});
	flushSync();
	button('Select all').click();
	await vi.waitFor(() => expect(document.body.textContent).toContain('3 selected'));
	expect(detections.list).toHaveBeenCalledWith({ ...filters, offset: 1, limit: 500 });
	button('Delete selected').click();
	await vi.waitFor(() => expect(confirm).toHaveBeenCalledTimes(1));
	expect(detections.delete).not.toHaveBeenCalled();
	vi.mocked(detections.delete).mockRejectedValueOnce({ status: 404 });
	button('Delete selected').click();
	await vi.waitFor(() => expect(onDeleted).toHaveBeenCalledWith(new Set(['b', 'c'])));
	expect(document.body.textContent).toContain('1 selected');
	button('Clear selection').click();
	flushSync();
	expect(button('Delete selected').disabled).toBe(true);
});

test('rejects a changed result count before selecting unseen recordings', async () => {
	vi.spyOn(detections, 'list').mockResolvedValueOnce({
		total: 0, detections: [], limit: 500, offset: 1
	});
	await expect(collectRecordingNames([{ File_Name: 'a' }], 2, {})).rejects.toThrow();
});

test.each(['Review', 'Library'])('%s deletes only the checked recordings', async page => {
	vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
	const date = '2026-09-29';
	const names = ['a.mp3', 'b.mp3', 'c.mp3'];
	const remove = vi.spyOn(detections, 'delete').mockResolvedValue({});
	vi.spyOn(window, 'confirm').mockReturnValue(true);
	auth.login('test');
	if (page === 'Review') {
		vi.spyOn(detections, 'dates').mockResolvedValue({ dates: [date] });
		vi.spyOn(species, 'list').mockResolvedValue({ species: [], total: 0 });
		vi.spyOn(detections, 'list').mockResolvedValue({
			detections: names.map(File_Name => ({
				File_Name, Date: date, Time: '10:00:00', Confidence: .9, Sci_Name: 'Test', Com_Name: 'Test'
			} as Detection)), total: 3, offset: 0, limit: 20
		});
		component = createClassComponent({ component: Review, target: document.body });
	} else {
		vi.spyOn(media, 'dates').mockResolvedValue({ dates: [date] });
		vi.spyOn(media, 'speciesForDate').mockResolvedValue({ date, species: [{ name: 'Test', count: 3 }] });
		vi.spyOn(media, 'speciesMeta').mockRejectedValue(new Error());
		vi.spyOn(media, 'filesForSpecies').mockResolvedValue({
			date, species: 'Test', files: names.map(name => ({ name, size: 100, has_spectrogram: false }))
		});
		component = createClassComponent({ component: Library, target: document.body });
		await vi.waitFor(() => expect(document.querySelector('option[value="Test"]')).toBeTruthy());
		const select = document.querySelector('#species') as HTMLSelectElement;
		select.value = 'Test';
		select.dispatchEvent(new Event('change'));
	}
	const check = (name: string) => document.querySelector<HTMLInputElement>(`[aria-label="Select ${name}"]`);
	await vi.waitFor(() => expect(check(names[0])).toBeTruthy());
	check(names[0])!.click();
	flushSync();
	check(names[2])!.click();
	flushSync();
	expect(document.body.textContent).toContain('2 selected');
	button('Delete selected').click();
	await vi.waitFor(() => expect(check(names[0])).toBeNull());
	expect(remove.mock.calls.map(([name]) => name)).toEqual([names[0], names[2]]);
	expect(check(names[1])?.checked).toBe(false);
});

vi.mock('$app/stores', async () => {
	const { readable } = await import('svelte/store');
	return { page: readable({ params: { sciName: 'Megascops asio' } }) };
});

test('Species selects across dates and pages, then deletes only the remaining selection', async () => {
	const { default: SpeciesPage } = await import('../src/routes/species/[sciName]/+page.svelte');
	const { integrations } = await import('../src/lib/api');
	const name = 'Megascops asio';
	vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
	vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
	vi.spyOn(integrations, 'image').mockResolvedValue(null);
	vi.spyOn(integrations, 'speciesLinks').mockRejectedValue(new Error());
	vi.spyOn(species, 'stats').mockResolvedValue({
		sci_name: name, com_name: 'Eastern Screech-Owl', total_detections: 13, days_detected: 2,
		first_detection: '2026-09-28', last_detection: '2026-09-29', avg_confidence: .8, max_confidence: .9
	});
	vi.spyOn(species, 'chartData').mockResolvedValue({ species: name, com_name: 'Owl', days: 30, data: [] });
	const rows = Array.from({ length: 13 }, (_, i) => ({
		File_Name: `owl-${i}.mp3`, Date: i === 12 ? '2026-09-28' : '2026-09-29', Time: '10:00:00',
		Confidence: .9, Sci_Name: name, Com_Name: 'Eastern Screech-Owl'
	} as Detection));
	const list = vi.spyOn(detections, 'list').mockImplementation(async ({ offset = 0, limit = 12 } = {}) =>
		({ detections: rows.slice(offset, offset + limit), total: rows.length, limit, offset }));
	const remove = vi.spyOn(detections, 'delete').mockImplementation(async filename => {
		rows.splice(rows.findIndex(row => row.File_Name === filename), 1);
	});
	vi.spyOn(window, 'confirm').mockReturnValue(true);
	auth.login('test');
	component = createClassComponent({ component: SpeciesPage, target: document.body });
	await vi.waitFor(() => expect(button('Select all')).toBeTruthy());
	button('Select all').click();
	await vi.waitFor(() => expect(document.body.textContent).toContain('13 selected'));
	expect(list).toHaveBeenLastCalledWith({ species: name, offset: 12, limit: 500 });
	button('Load more').click();
	const older = () => document.querySelector<HTMLInputElement>('[aria-label="Select owl-12.mp3"]');
	await vi.waitFor(() => expect(older()?.checked).toBe(true));
	older()!.click();
	flushSync();
	button('Delete selected').click();
	await vi.waitFor(() => expect(document.body.textContent).toContain('Showing 1 of 1'));
	expect(remove).toHaveBeenCalledTimes(12);
	expect(older()?.checked).toBe(false);
	button('Select all').click();
	await vi.waitFor(() => expect(older()?.checked).toBe(true));
	button('Delete selected').click();
	await vi.waitFor(() => expect(document.body.textContent).toContain('No recordings remain'));
});
