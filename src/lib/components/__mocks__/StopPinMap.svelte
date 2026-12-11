<script lang="ts">
	import type { Point } from '#lib/geo.js';

	interface Props {
		pin: Point | null;
		radius?: number;
		onselect: (point: Point) => void;
	}
	let { pin, radius, onselect }: Props = $props();
</script>

<p data-testid="stop-pin-map">
	{pin ? `${pin.latitude},${pin.longitude}` : 'no pin'} @ {radius} m
</p>
<button type="button" onclick={() => onselect({ latitude: 40.5, longitude: -111.9 })}>
	Select test point
</button>
