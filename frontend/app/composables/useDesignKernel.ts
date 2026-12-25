import wasmUrl from 'manifold-3d/manifold.wasm?url';
import type { DesignKernel } from '~/lib/design/kernel';
import { loadKernel } from '~/lib/design/kernel';

/**
 * The geometry kernel of the 3D workshop, for the component that calls this:
 * started when it is shown, freed when it goes. `failed` tells that the browser
 * could not start it.
 */
export function useDesignKernel() {
  const kernel = shallowRef<DesignKernel | null>(null);
  const failed = ref(false);
  let gone = false;

  const ready = loadKernel(wasmUrl).then((loaded) => {
    if (gone) loaded.dispose();
    else kernel.value = markRaw(loaded);
    return !gone;
  }, (error) => {
    console.error('[design] the geometry kernel did not start:', error);
    failed.value = true;
    return false;
  });

  onBeforeUnmount(() => {
    gone = true;
    kernel.value?.dispose();
    kernel.value = null;
  });

  return { kernel, failed, ready };
}
