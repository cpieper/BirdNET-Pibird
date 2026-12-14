import { detections, type Detection } from './api';

export async function collectRecordingNames(
	loaded: Pick<Detection, 'File_Name'>[],
	total: number,
	filters: Parameters<typeof detections.list>[0]
) {
	const names = loaded.map(item => item.File_Name);
	while (names.length < total) {
		const page = await detections.list({ ...filters, offset: names.length, limit: 500 });
		if (page.total !== total || !page.detections.length) throw new Error('Results changed');
		names.push(...page.detections.map(item => item.File_Name));
	}
	return names;
}
