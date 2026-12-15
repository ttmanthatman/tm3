export type TtsProvider = "mimo" | "doubao" | "qwen";
export type TtsVoice = { id: string; name: string; gender: "male" | "female" | "unknown"; language: string; previewUrl?: string };

// These application presets use fixed, operator-provisioned reference WAV files.
export type MimoCloneVoice = TtsVoice & { referenceDigest: string; referenceBytes: number };
export const MIMO_CLONE_VOICES: readonly MimoCloneVoice[] = [
  { id: "mimo-clone-qinwen-3", name: "浑厚钦文 3.0（MiMo 复刻）", gender: "male", language: "中文",
    referenceDigest: "7390affbe92d60a2aafc3b85b47031a00bd98fca5c7b563a7c7389dba93f3dd6", referenceBytes: 1028814 },
  { id: "mimo-clone-meiyu-3", name: "从容美玉 3.0（MiMo 复刻）", gender: "female", language: "中文",
    referenceDigest: "41d35b79bdc996d1dbef94a0706b64be66b13aa234b8b5c148e13710836d9eff", referenceBytes: 178638 }
];

export const mimoCloneVoice = (id: string) => MIMO_CLONE_VOICES.find(voice => voice.id === id);

// Official catalog snapshot, checked 2026-12-15. IDs are scoped to the provider/model.
export const TTS_VOICES: Record<TtsProvider, TtsVoice[]> = {
  "mimo": [
    {
      "id": "mimo_default",
      "name": "MiMo 默认",
      "gender": "unknown",
      "language": "随集群变化"
    },
    {
      "id": "冰糖",
      "name": "冰糖",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-1-bingtang.wav"
    },
    {
      "id": "茉莉",
      "name": "茉莉",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-2-moli.wav"
    },
    {
      "id": "苏打",
      "name": "苏打",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-3-suda.wav"
    },
    {
      "id": "白桦",
      "name": "白桦",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-4-baihua.wav"
    },
    {
      "id": "Mia",
      "name": "Mia",
      "gender": "female",
      "language": "英语",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-5-mia.wav"
    },
    {
      "id": "Chloe",
      "name": "Chloe",
      "gender": "female",
      "language": "英语",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-6-chloe.wav"
    },
    {
      "id": "Milo",
      "name": "Milo",
      "gender": "male",
      "language": "英语",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-7-milo.wav"
    },
    {
      "id": "Dean",
      "name": "Dean",
      "gender": "male",
      "language": "英语",
      "previewUrl": "https://aistudio-cdn.xiaomimimo.com/xiaomimimo-static/blog/tts-2-5/voice-preview-8-dean.wav"
    }
  ],
  "doubao": [
    {
      "id": "ICL_uranus_male_bvsc313_tob_v3",
      "name": "浑厚钦文 3.0",
      "gender": "male",
      "language": "中文"
    },
    {
      "id": "ICL_uranus_female_yue_tob_v3",
      "name": "从容美玉 3.0",
      "gender": "female",
      "language": "中文"
    },
    {
      "id": "multi_female_tuanzi_v3_uranus_bigtts",
      "name": "团子 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_4bedf8ea04e52978d56b00d358f397ca.wav"
    },
    {
      "id": "multi_male_taocheng_v3_uranus_bigtts",
      "name": "小天 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_4b5db3c199e94e5eaa70e32e882243ff.wav"
    },
    {
      "id": "multi_male_m191_v3_uranus_bigtts",
      "name": "云舟 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_0f913f682e40df02f45e4a00d1a2d5cb.wav"
    },
    {
      "id": "multi_female_zhixingnv_v3_uranus_bigtts",
      "name": "知性女声 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_11dec51cfb1a88f6eb9188742d7f36c3.mp3"
    },
    {
      "id": "multi_female_xinlingjitang_v3_uranus_bigtts",
      "name": "心灵鸡汤 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_0fe84b3ef7c4c67a9d768ded583257df.mp3"
    },
    {
      "id": "multi_male_jamie_v3_uranus_bigtts",
      "name": "Jamie 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_35c066d67b737bbf96e476798142f72c.wav"
    },
    {
      "id": "multi_female_wenrouxiaoya_v3_uranus_bigtts",
      "name": "温柔小雅 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_82c2782b2bf6b13700dac469f9c27e00.mp3"
    },
    {
      "id": "multi_male_youyoujunzi_v3_uranus_bigtts",
      "name": "悠悠君子 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_2f5df3b5f1f2262dee2244d5553a4fa2.mp3"
    },
    {
      "id": "multi_female_wenroushunv_v3_uranus_bigtts",
      "name": "温柔淑女 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_2cc58593ed9eaffcf7a44bd95bc344e5.mp3"
    },
    {
      "id": "multi_male_yangguangqingnian_v3_uranus_bigtts",
      "name": "阳光青年 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_cdf55bd5cc6a40816bafd9f2983871e3.mp3"
    },
    {
      "id": "multi_female_kefunvsheng_v3_uranus_bigtts",
      "name": "暖阳女声 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_cc09ebca7afa026dc3b307f7561f63dc.mp3"
    },
    {
      "id": "multi_female_huoliyingxiao_nv_v3_uranus_bigtts",
      "name": "活力小满 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_fac4b75253fbdf4d078e897a630a9e21.mp3"
    },
    {
      "id": "multi_female_wenroucuishou_lingling_v3_uranus_bigtts",
      "name": "外呼凌凌 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_d8a4c80b4af5b86ed696c8ea01c69bb1.mp3"
    },
    {
      "id": "multi_female_jietingkefu_wanjun_v3_uranus_bigtts",
      "name": "客服婉君 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_83856546fe42ac22371a1e4b78abe2d9.mp3"
    },
    {
      "id": "multi_female_yingxiaokefu_xiaonan_v3_uranus_bigtts",
      "name": "营销小楠 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_21df81ad5eaa3d1029f4eeb4338967b0.mp3"
    },
    {
      "id": "multi_female_sarah_v3_uranus_bigtts",
      "name": "Sarah 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_aca21fe274c60aab2352b57bd23b59e2.mp3"
    },
    {
      "id": "multi_female_wenrouzhishijieshuonv_v3_uranus_bigtts",
      "name": "Megan 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_272c2094bedeac0d2ec771c219f86c6f.mp3"
    },
    {
      "id": "multi_female_scarlet_p1_v3_uranus_bigtts",
      "name": "Scarlet 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_5c5ed3a5b9509254984e5e1008772449.mp3"
    },
    {
      "id": "multi_female_lana_del_rey_parky_s_p1_v3_uranus_bigtts",
      "name": "Ivy 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_5e8acb408c1dda707dab340ec78cf47b.mp3"
    },
    {
      "id": "multi_female_jenny_v3_uranus_bigtts",
      "name": "Jenny 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_2d4a5e0fa77052381bb5aca6e3d0d173.mp3"
    },
    {
      "id": "multi_female_yingyujiaoxue_v3_uranus_bigtts",
      "name": "Tina老师 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_cb866e18319a23d839e70fafc39f7892.mp3"
    },
    {
      "id": "multi_female_zendaya_p1_v3_uranus_bigtts",
      "name": "Zendaya 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_7ce85a5b1a5df874c61ff5bbc40501a2.mp3"
    },
    {
      "id": "multi_female_myra_cmb_v3_uranus_bigtts",
      "name": "Sunny 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_7608f74673225ee7b9507783cae1d6c6.mp3"
    },
    {
      "id": "multi_female_myra_v3_uranus_bigtts",
      "name": "Myra 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_c9412869f09850dc5da5fc1e8fe42a1f.mp3"
    },
    {
      "id": "multi_male_michael_kevin_v3_uranus_bigtts",
      "name": "Michael_Kevin 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_79c1d3a020acf1c4180009477c3fc5f8.mp3"
    },
    {
      "id": "multi_male_michael_v3_uranus_bigtts",
      "name": "Hank 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_9913131949cb1b9c79d8c1904860435c.mp3"
    },
    {
      "id": "multi_female_mel_v3_uranus_bigtts",
      "name": "Mel 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_c7ca69cf05600613d16a3edd04702b6f.mp3"
    },
    {
      "id": "multi_male_kevin_v3_uranus_bigtts",
      "name": "Kevin 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_e8911393a7375d50ab04a099e105e091.mp3"
    },
    {
      "id": "multi_male_josh_coery_v3_uranus_bigtts",
      "name": "Josiah 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_bb1371b05c5e47b664ad7c63396a4b70.mp3"
    },
    {
      "id": "multi_female_xiaoxue_v3_uranus_bigtts",
      "name": "儿童绘本 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_543785cdd323900a3930b6f284685b7c.mp3"
    },
    {
      "id": "multi_male_xuanyijieshuo_v3_uranus_bigtts",
      "name": "悬疑解说 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_451d50f750c70fb7b7901607340b7a7f.mp3"
    },
    {
      "id": "multi_female_shaoergushi_v3_uranus_bigtts",
      "name": "少儿故事 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_5414e25366990b1048bb81abd4af10bf.mp3"
    },
    {
      "id": "multi_male_shenyeboke_v3_uranus_bigtts",
      "name": "深夜播客 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_edf95a8990534a957eaf08d9c01eae1b.mp3"
    },
    {
      "id": "multi_male_qingcang_v3_uranus_bigtts",
      "name": "擎苍 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_fbd5817a9532ae4762ce99ec540f4551.mp3"
    },
    {
      "id": "multi_male_m208_v3_uranus_bigtts",
      "name": "Levi 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_4360efca59d39be6f7dec5bb75038cf4.wav"
    },
    {
      "id": "multi_male_audiobooknick_v3_uranus_bigtts",
      "name": "Peter 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_02e8eabb0cf31639eb382a3caa5666d9.mp3"
    },
    {
      "id": "multi_male_mpho_v3_uranus_bigtts",
      "name": "Owen 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_22545a2d1b0e8781d6b2a7e38b6c9dcc.mp3"
    },
    {
      "id": "multi_male_benukaudiobook_v3_uranus_bigtts",
      "name": "Tobias 3.0",
      "gender": "male",
      "language": "英语（英式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_8d139c4217d637f61fd32627f16e52d6.wav"
    },
    {
      "id": "multi_male_marcus_v3_uranus_bigtts",
      "name": "Marcus 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_01dbe28f815a36c57e6bbe48fdaa174d.mp3"
    },
    {
      "id": "multi_female_tvbnv_v3_uranus_bigtts",
      "name": "TVB女声 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_7c040c352a50a65fe6032ebd9ed1fef8.mp3"
    },
    {
      "id": "multi_male_yizhipiannan_v3_uranus_bigtts",
      "name": "译制片男 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_e9686873da60cd89c4d508415c2309a1.mp3"
    },
    {
      "id": "multi_female_qiaopinv_v3_uranus_bigtts",
      "name": "俏皮女声 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_44f04954fdbe35cd6a1bf2715d00fa23.mp3"
    },
    {
      "id": "multi_male_sunwukong_v3_uranus_bigtts",
      "name": "猴哥 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_d755a4d1a72c2e3d13be0597b1c88b54.mp3"
    },
    {
      "id": "multi_female_peiqi_v3_uranus_bigtts",
      "name": "佩奇猪 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_be41d54411b9dfcee24757ecde663d41.mp3"
    },
    {
      "id": "multi_male_ruyayichen_v3_uranus_bigtts",
      "name": "儒雅逸辰 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_b316a4beeb06943c618d7d5c8a6caf34.mp3"
    },
    {
      "id": "multi_female_mizai_v3_uranus_bigtts",
      "name": "黑猫侦探社咪仔 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_c24ef8a71861ba40dde4e5dab5fd0bc9.mp3"
    },
    {
      "id": "multi_male_liangsangmengzai_v3_uranus_bigtts",
      "name": "亮嗓萌仔 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_a791d8ff3b92708361c6fcb907fd57df.mp3"
    },
    {
      "id": "multi_female_liuchangnv_v3_uranus_bigtts",
      "name": "流畅女声 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_308b020a84a8394223cb405d8f16c0bc.mp3"
    },
    {
      "id": "multi_male_lanyinmianbao_v3_uranus_bigtts",
      "name": "懒音绵宝 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_ba145c25d700a0ba6cf8a64ab6532cf1.mp3"
    },
    {
      "id": "multi_female_chunribu_v3_uranus_bigtts",
      "name": "春日部姐姐 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_cb2098f9f4e7c998c3c6d89e95749555.mp3"
    },
    {
      "id": "multi_female_xiaohe_taiwan_v3_uranus_bigtts",
      "name": "小何 3.0",
      "gender": "female",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_6092144ee11ad988d864d5bb4da0ba0a.mp3"
    },
    {
      "id": "multi_male_kailangdidi_v3_uranus_bigtts",
      "name": "开朗弟弟 3.0",
      "gender": "male",
      "language": "中文",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_4e2efd8d7e09442bd4b3cbd8ccdccbcb.mp3"
    },
    {
      "id": "multi_male_tim_v3_uranus_bigtts",
      "name": "Tim 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_7daa5dfcecce8c4533d1dd51431f73a8.wav"
    },
    {
      "id": "multi_female_stokie_v3_uranus_bigtts",
      "name": "Stokie 3.0",
      "gender": "female",
      "language": "英语（英式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_dcaf69e39765b812985fc5293ff384bd.wav"
    },
    {
      "id": "multi_female_lisa_v3_uranus_bigtts",
      "name": "Lisa 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_1059a6649e671c939e0f0ddff6f9c38e.wav"
    },
    {
      "id": "multi_female_lisaamused_v3_uranus_bigtts",
      "name": "Grace 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_25340f84ae4dfbe89ad6455da55c02ad.wav"
    },
    {
      "id": "multi_female_dacey_v3_uranus_bigtts",
      "name": "Dacey 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_c97050c55b0d411225eb466b5dacfee2.wav"
    },
    {
      "id": "multi_male_emompho_v3_uranus_bigtts",
      "name": "Mpho 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_176aca1fa6748ffcd818794fb96e24d3.mp3"
    },
    {
      "id": "multi_female_emosarah_v3_uranus_bigtts",
      "name": "Naomi 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_59324592638d0a304178f0fb86c2cd59.mp3"
    },
    {
      "id": "multi_female_changshadialectfemalevoicedb_1_v3_uranus_bigtts",
      "name": "长沙小湘 3.0",
      "gender": "female",
      "language": "长沙话",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_1a17b0dd71659fbb53c869f6b467ad6d.mp3"
    },
    {
      "id": "multi_male_cantonesemalevoicedb_3_v3_uranus_bigtts",
      "name": "粤语小滨 3.0",
      "gender": "male",
      "language": "粤语（香港口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_e38f383301bffd330ed06812c87ab53e.mp3"
    },
    {
      "id": "multi_female_henandialectfemalevoicedb_1_v3_uranus_bigtts",
      "name": "豫州小妮 3.0",
      "gender": "female",
      "language": "河南话",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_b138168bb04b0ad36ae296eb006e1ad0.mp3"
    },
    {
      "id": "multi_female_sichuandialectfemalevoicedb_3_v3_uranus_bigtts",
      "name": "安逸川妹 3.0",
      "gender": "female",
      "language": "四川话",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_48ec5c531d3be00908909c4aa8fbd10c.mp3"
    },
    {
      "id": "multi_female_cantonesefemalevoicedb_4_v3_uranus_bigtts",
      "name": "粤语小洁 3.0",
      "gender": "female",
      "language": "粤语（香港口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_347ddab5aa5101d95dffe14dfe6fb043.mp3"
    },
    {
      "id": "multi_female_sharron_v3_uranus_bigtts",
      "name": "Sharron 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_fc5e44ea5d1535f3cc627fe7bd10440f.mp3"
    },
    {
      "id": "multi_male_motivational-coach_v3_uranus_bigtts",
      "name": "Rory 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_0c01f50174289df86172326e0db0c46a.mp3"
    },
    {
      "id": "multi_female_rachel_p1_v3_uranus_bigtts",
      "name": "Rachel 3.0",
      "gender": "female",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_41c3a28bb48bdb28d2d5ae7172c34600.mp3"
    },
    {
      "id": "multi_male_michael-mouse_v3_uranus_bigtts",
      "name": "Chip 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_068fe83b0898a8bb3a94604f6d4225ef.mp3"
    },
    {
      "id": "multi_male_joker_v3_uranus_bigtts",
      "name": "Joker 3.0",
      "gender": "male",
      "language": "英语（美式口音）",
      "previewUrl": "https://portal.volccdn.com/obj/volcfe/cloud-universal-doc/upload_e0062e52630ab48b37484a620b8daf4d.mp3"
    }
  ],
  "qwen": [
    {
      "id": "Cherry",
      "name": "芊悦",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250211/tixcef/cherry.wav"
    },
    {
      "id": "Serena",
      "name": "苏瑶",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250211/bxokea/serena.wav"
    },
    {
      "id": "Ethan",
      "name": "晨煦",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250211/emaqdp/ethan.wav"
    },
    {
      "id": "Chelsie",
      "name": "千雪",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250211/vnpxgw/chelsie.wav"
    },
    {
      "id": "Momo",
      "name": "茉兔",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/rvzrcx/Momo.wav"
    },
    {
      "id": "Vivian",
      "name": "十三",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/eetwkj/Vivian.wav"
    },
    {
      "id": "Moon",
      "name": "月白",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/bcaqju/Moon.wav"
    },
    {
      "id": "Maia",
      "name": "四月",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/fewawx/Maia.wav"
    },
    {
      "id": "Kai",
      "name": "凯",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/maiqbf/Kai.wav"
    },
    {
      "id": "Nofish",
      "name": "不吃鱼",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/xurcmx/Nofish.wav"
    },
    {
      "id": "Bella",
      "name": "萌宝",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/optibu/Bella.wav"
    },
    {
      "id": "Jennifer",
      "name": "詹妮弗",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/fejjiv/Jennifer.wav"
    },
    {
      "id": "Ryan",
      "name": "甜茶",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/wsytum/Ryan.wav"
    },
    {
      "id": "Katerina",
      "name": "卡捷琳娜",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/fschpb/Katerina.wav"
    },
    {
      "id": "Aiden",
      "name": "艾登",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/hgxtqi/Aiden.wav"
    },
    {
      "id": "Eldric Sage",
      "name": "沧明子",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/hbvhwj/Eldric+Sage.wav"
    },
    {
      "id": "Mia",
      "name": "乖小妹",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/gpvlix/Mia.wav"
    },
    {
      "id": "Mochi",
      "name": "沙小弥",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/zapcpe/Mochi.wav"
    },
    {
      "id": "Bellona",
      "name": "燕铮莺",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/wztwli/Bellona.wav"
    },
    {
      "id": "Vincent",
      "name": "田叔",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/skfrkq/Vincent.wav"
    },
    {
      "id": "Bunny",
      "name": "萌小姬",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/aswewm/Bunny.wav"
    },
    {
      "id": "Neil",
      "name": "阿闻",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/ucmfkt/Neil.wav"
    },
    {
      "id": "Elias",
      "name": "墨讲师",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/rhbvqx/Elias.wav"
    },
    {
      "id": "Arthur",
      "name": "徐大爷",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/ynqwyu/Arthur.wav"
    },
    {
      "id": "Nini",
      "name": "邻家妹妹",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/lppeba/Nini.wav"
    },
    {
      "id": "Seren",
      "name": "小婉",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/xlksoe/Seren.wav"
    },
    {
      "id": "Pip",
      "name": "顽屁小孩",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/gqxoub/Pip.wav"
    },
    {
      "id": "Stella",
      "name": "少女阿月",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/azikxr/Stella.wav"
    },
    {
      "id": "Bodega",
      "name": "博德加",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/jxnuap/Bodega.wav"
    },
    {
      "id": "Sonrisa",
      "name": "索尼莎",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/uywoxb/Sonrisa.wav"
    },
    {
      "id": "Alek",
      "name": "阿列克",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/wtklus/Alek.wav"
    },
    {
      "id": "Dolce",
      "name": "多尔切",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/pirhim/Dolce.wav"
    },
    {
      "id": "Sohee",
      "name": "素熙",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/wwphft/Sohee.wav"
    },
    {
      "id": "Ono Anna",
      "name": "小野杏",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/mvfbxy/Ono+Anna.wav"
    },
    {
      "id": "Lenn",
      "name": "莱恩",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/arnzdt/Lenn.wav"
    },
    {
      "id": "Emilien",
      "name": "埃米尔安",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/qltlde/Emilien.wav"
    },
    {
      "id": "Andre",
      "name": "安德雷",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/hhfogy/Andre.wav"
    },
    {
      "id": "Radio Gol",
      "name": "拉迪奥·戈尔",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20251120/vnezxq/Radio+Gol.wav"
    },
    {
      "id": "Jada",
      "name": "上海-阿珍",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/qjfmmi/Jada.wav"
    },
    {
      "id": "Dylan",
      "name": "北京-晓东",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/ultaxm/Dylan.wav"
    },
    {
      "id": "Li",
      "name": "南京-老李",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250916/frgdes/Li.wav"
    },
    {
      "id": "Marcus",
      "name": "陕西-秦川",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/dwnnrg/Marcus.wav"
    },
    {
      "id": "Roy",
      "name": "闽南-阿杰",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/stsfsz/Roy.wav"
    },
    {
      "id": "Peter",
      "name": "天津-李彼得",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/twvnsp/Peter.wav"
    },
    {
      "id": "Sunny",
      "name": "四川-晴儿",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/jtrktt/Sunny.wav"
    },
    {
      "id": "Eric",
      "name": "四川-程川",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/qhbznw/Eric.wav"
    },
    {
      "id": "Rocky",
      "name": "粤语-阿强",
      "gender": "male",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/kfxxgp/Rocky.wav"
    },
    {
      "id": "Kiki",
      "name": "粤语-阿清",
      "gender": "female",
      "language": "多语言（详见官方列表）",
      "previewUrl": "https://help-static-aliyun-doc.aliyuncs.com/file-manage-files/zh-CN/20250910/qwinef/KiKi.wav"
    }
  ]
};
export const TTS_VOICE_SOURCES = {
  "mimo": "https://mimo.xiaomi.com/mimo-v2-5-tts/index-zh",
  "doubao": "https://docs.volcengine.com/docs/doubao-voice/voice-list-3-0-1?lang=zh",
  "qwen": "https://help.aliyun.com/zh/model-studio/qwen-tts-voice-list"
};
