export type ImageKind = "user" | "space"

/** The two places an image is edited, with their shape and their words. */
export const KINDS = {
  user: {
    shape: "circle",
    /** Edge of the avatar in settings rows, in px (fixed: no layout shift). */
    size: 64,
    sample: { name: "Marina Costa", email: "marina@aurora.com.br" },
    label: "Foto",
    description: "Aparece no seu menu e para as pessoas dos seus espaços.",
    noun: "foto",
    pick: "Enviar foto",
    replace: "Trocar foto",
    remove: "Remover foto",
    removed: "Foto removida",
    cropTitle: "Ajustar foto",
    cropHint: "Arraste para enquadrar e use o zoom para aproximar.",
    stage: "Enquadramento da foto",
    save: "Salvar foto",
    uploading: "Enviando foto",
    uploadFailed: "Não foi possível enviar a foto.",
    drop: "Solte para enviar",
  },
  space: {
    shape: "square",
    size: 64,
    sample: { name: "Ateliê Aurora", email: "" },
    label: "Logo",
    description: "Aparece no seletor de espaços e nos convites.",
    noun: "logo",
    pick: "Enviar logo",
    replace: "Trocar logo",
    remove: "Remover logo",
    removed: "Logo removido",
    cropTitle: "Ajustar logo",
    cropHint: "Arraste para enquadrar e use o zoom para aproximar.",
    stage: "Enquadramento do logo",
    save: "Salvar logo",
    uploading: "Enviando logo",
    uploadFailed: "Não foi possível enviar o logo.",
    drop: "Solte para enviar",
  },
} as const satisfies Record<ImageKind, unknown>

export type CropShape = (typeof KINDS)[ImageKind]["shape"]

/** The mask and the slot share one corner radius, so the crop previews true. */
export const SHAPE_RADIUS: Record<CropShape, string> = {
  circle: "rounded-full",
  square: "rounded-[22%]",
}
