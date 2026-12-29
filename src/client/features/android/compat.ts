// Initial chunks and lazy readers use these on Android 10 WebView.
import "core-js/actual/array/at";
import "core-js/actual/array/find-last";
import "core-js/actual/array/find-last-index";
import "core-js/actual/array/to-sorted";
import "core-js/actual/array/to-reversed";
import "core-js/actual/string/at";
import "core-js/actual/string/replace-all";
import "core-js/actual/object/has-own";
import "core-js/actual/structured-clone";
import "core-js/actual/promise/all-settled";
import "core-js/actual/global-this";
import "core-js/actual/promise/with-resolvers";
import { fallbackRandomId } from "../../randomId";

if (navigator.userAgent.includes("ChangLiao/") && !crypto.randomUUID) {
  Object.defineProperty(crypto, "randomUUID", { value: fallbackRandomId, configurable: true });
}
