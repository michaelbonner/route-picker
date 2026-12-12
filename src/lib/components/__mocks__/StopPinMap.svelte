<script lang="ts">
	import { DEFAULT_STOP_RADIUS_METERS, type Point } from '#lib/geo.js';
	import type { Trip } from '#lib/server/db/schema.js';

	interface Props {
		trips: Trip[];
		pin: Point | null;
		radius?: number;
		onselect: (point: Point) => void;
	}
	let { trips, pin, radius = DEFAULT_STOP_RADIUS_METERS, onselect }: Props = $props();
</script>

<p data-testid="stop-pin-map" data-trip-count={trips.length}>
	{pin ? `${pin.latitude},${pin.longitude}` : 'no pin'} @ {radius} m
</p>
<button type="button" onclick={() => onselect({ latitude: 40.5, longitude: -111.9 })}>
	Select test point
</button>
