import type { PreparedTalkCategory, PreparedTalkItem, PreparedTalkPlan } from "@/lib/types/preparedTalk";

const PILARES_PLAN_CREATED_AT = 1784947200000;

const pilaresCategories = [
  {
    title: "到达后说明来意",
    items: [
      [
        "说明来补交材料",
        "你好，下午好。我来补交 James Li 缺少的材料。",
        "Hola, buenas tardes. Vengo a entregar los documentos faltantes de James Li.",
      ],
      [
        "说明通知内容",
        "我收到通知，说责任书里有些信息没有填写完整，还需要监护人的身份证件或居留卡复印件。",
        "Recibí un aviso indicando que faltaban algunos datos en la carta responsiva y una copia de la identificación o residencia del tutor.",
      ],
    ],
  },
  {
    title: "把材料交给对方",
    items: [
      [
        "交责任书",
        "这是已经补充完整的责任书。",
        "Aquí está la carta responsiva con la información completa.",
      ],
      [
        "交永久居民卡复印件",
        "这是我的墨西哥永久居民卡复印件。",
        "Y aquí está la copia de mi tarjeta de residente permanente.",
      ],
      [
        "说明正反面复印件",
        "我带了居留卡正反面的复印件。",
        "Traje la copia de ambos lados de la tarjeta.",
      ],
    ],
  },
  {
    title: "请对方检查",
    items: [
      [
        "请检查材料是否完整",
        "可以帮我检查一下，现在材料是否已经完整了吗？",
        "¿Podría revisar si ahora el expediente está completo, por favor?",
      ],
      [
        "问责任书缺什么",
        "责任书里还缺什么信息吗？",
        "¿Falta algún dato en la carta responsiva?",
      ],
      [
        "问是否还要材料",
        "还需要其他材料吗？",
        "¿Necesitan algún otro documento?",
      ],
      [
        "确认 James 材料完整",
        "James 的材料现在已经完整了吗？",
        "¿El expediente de James ya está completo?",
      ],
    ],
  },
  {
    title: "签字和蓝色墨水",
    items: [
      [
        "问是否用蓝色笔签字",
        "我已经打印好了，需要现在用蓝色笔签字吗？",
        "Ya imprimí el documento. ¿Debo firmarlo ahora con tinta azul?",
      ],
      [
        "问两页是否都签字",
        "两页都需要签字吗？",
        "¿Tengo que firmar las dos páginas?",
      ],
      [
        "确认签字位置",
        "应该签在这里，对吗？",
        "¿Debo firmar aquí?",
      ],
    ],
  },
  {
    title: "确认永久居民卡",
    items: [
      [
        "确认永久居民卡可作身份证明",
        "我没有 INE，这张永久居民卡可以作为监护人的身份证明吗？",
        "No tengo INE. ¿Esta tarjeta de residente permanente es válida como identificación del tutor?",
      ],
      [
        "确认复印件清楚",
        "这份复印件够清楚吗？",
        "¿La copia está suficientemente clara?",
      ],
    ],
  },
  {
    title: "确认夏令营报名",
    items: [
      [
        "确认可以参加夏令营",
        "补交这些材料以后，James 就可以正常参加夏令营了，对吗？",
        "Después de entregar estos documentos, James podrá participar normalmente en el curso de verano, ¿verdad?",
      ],
      [
        "确认开始日期",
        "James 是7月27日开始，对吗？",
        "James empieza el 27 de julio, ¿correcto?",
      ],
      [
        "确认时间",
        "时间是上午10点到下午2点，对吗？",
        "El horario es de las diez de la mañana a las dos de la tarde, ¿correcto?",
      ],
    ],
  },
  {
    title: "确认材料已经收到",
    items: [
      [
        "请求收到确认",
        "可以给我一个已经收到材料的确认吗？",
        "¿Podría darme una confirmación de que recibieron los documentos?",
      ],
      [
        "请在名单标记完整",
        "可以在名单上标记 James 的材料已经完整了吗？",
        "¿Podrían marcar en la lista que el expediente ya está completo?",
      ],
      [
        "最终确认不缺材料",
        "那么，James 的材料现在已经完整了，不再缺别的东西了，对吗？",
        "Entonces, ¿el expediente de James ya está completo y no falta nada más?",
      ],
    ],
  },
] as const;

function createItem(
  categoryIndex: number,
  itemIndex: number,
  globalIndex: number,
  title: string,
  chineseText: string,
  spanishText: string
): PreparedTalkItem {
  return {
    id: `default-pilares-james-item-${categoryIndex + 1}-${itemIndex + 1}`,
    title,
    sourceText: chineseText,
    spanishText,
    chineseText,
    status: "pending",
    generationStatus: "idle",
    important: false,
    isExpanded: false,
    sortOrder: globalIndex,
    createdAt: PILARES_PLAN_CREATED_AT,
    updatedAt: PILARES_PLAN_CREATED_AT,
  };
}

function createCategory(
  category: (typeof pilaresCategories)[number],
  categoryIndex: number,
  startingItemIndex: number
): PreparedTalkCategory {
  return {
    id: `default-pilares-james-category-${categoryIndex + 1}`,
    title: category.title,
    isCollapsed: true,
    isLocked: false,
    sortOrder: categoryIndex,
    items: category.items.map(([title, chineseText, spanishText], itemIndex) =>
      createItem(categoryIndex, itemIndex, startingItemIndex + itemIndex, title, chineseText, spanishText)
    ),
  };
}

export const DEFAULT_PREPARED_TALK_PLANS: PreparedTalkPlan[] = [
  {
    id: "default-pilares-james-materials",
    scenarioId: "pilares-james-materials",
    title: "PILARES 补交 James 材料",
    displayLanguageOrder: "chinese-first",
    categories: pilaresCategories.map((category, categoryIndex) => {
      const startingItemIndex = pilaresCategories
        .slice(0, categoryIndex)
        .reduce((total, current) => total + current.items.length, 0);
      return createCategory(category, categoryIndex, startingItemIndex);
    }),
    createdAt: PILARES_PLAN_CREATED_AT,
    updatedAt: PILARES_PLAN_CREATED_AT,
  },
];
