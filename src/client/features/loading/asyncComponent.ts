import { defineAsyncComponent, defineComponent, reactive, type AsyncComponentLoader, type Component } from "vue";

export const featureLoadState = reactive({ pending: 0, failed: false });
const unavailable = defineComponent({ setup: () => () => null });

// Only a view requested by the user shows status. Idle preloads remain silent.
export function defineRecoverableAsyncComponent<T extends Component>(loader: AsyncComponentLoader<T>) {
  return defineAsyncComponent({
    // The shared notice supplies recovery; this placeholder forwards no refs.
    errorComponent: unavailable,
    // Keep component refs empty until the real workspace is ready. A loading
    // component would expose a different public interface through those refs.
    loader: async () => {
      featureLoadState.pending++;
      try { return await loader(); }
      finally { featureLoadState.pending--; }
    },
    onError(error, retry, fail, attempts) {
      if (attempts <= 2 && /fetch dynamically imported|loading dynamically imported|Importing a module script failed|preload CSS|Loading.*chunk.*failed|Load failed|NetworkError/i.test(error.message)) {
        retry();
      } else {
        featureLoadState.failed = true;
        fail();
      }
    }
  });
}
