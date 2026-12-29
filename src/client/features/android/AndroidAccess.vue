<script setup lang="ts">
import { ref } from "vue";
import { QrCode } from "lucide-vue-next";
import AppModal from "../../components/ui/AppModal.vue";
import { androidShell, nativeAction } from "./host";

const qrOpen = ref(false);
const image = ref("");
const address = location.origin;
const error = ref(false);
async function showQr() {
  qrOpen.value = true;
  error.value = false;
  try {
    const { default: qr } = await import("qrcode-generator");
    const code = qr(0, "M");
    code.addData(address);
    code.make();
    image.value = code.createDataURL(7, 28);
  } catch {
    error.value = true;
  }
}
</script>
<template>
  <button v-if="androidShell" type="button" class="text-btn android-access" @click="nativeAction('settings')">畅聊吧设置与服务器管理</button>
  <button v-else type="button" class="text-btn android-access" @click="showQr"><QrCode :size="18" />使用安卓客户端连接</button>
  <AppModal :open="qrOpen" title="使用畅聊吧扫码连接" @close="qrOpen = false">
    <div class="room-qr">
      <img v-if="image" :src="image" alt="当前聊天室地址二维码" />
      <p v-else>{{ error ? '二维码生成失败，请手动输入地址' : '正在生成二维码…' }}</p>
      <b>{{ address }}</b>
      <p>打开畅聊吧，选择「扫一扫」。二维码只包含地址，登录需使用自己的账号。</p>
    </div>
  </AppModal>
</template>
<style scoped>
.android-access { display:flex; align-items:center; justify-content:center; gap:6px; min-height:44px; margin:auto; }
.room-qr { text-align:center; overflow-wrap:anywhere; }
.room-qr img { display:block; margin:4px auto 16px; width:min(100%,260px); image-rendering:pixelated; }
</style>
