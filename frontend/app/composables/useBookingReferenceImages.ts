import { onBeforeUnmount, ref } from 'vue'

const MAX_IMAGES = 5
const MAX_IMAGE_SIZE = 5 * 1024 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

interface ImagePreview {
  file: File
  url: string
}

export function useBookingReferenceImages() {
  const selected = ref<ImagePreview[]>([])
  const error = ref('')
  const files = () => selected.value.map(({ file }) => file)

  function handleChange(event: Event): void {
    const input = event.target as HTMLInputElement
    const chosen = Array.from(input.files ?? [])
    input.value = ''
    if (chosen.length === 0) return

    error.value = ''
    if (selected.value.length + chosen.length > MAX_IMAGES) {
      error.value = 'Puedes adjuntar hasta 5 imágenes por cita.'
      return
    }
    if (chosen.some((file) => !ALLOWED_TYPES.includes(file.type))) {
      error.value = 'Las imágenes deben ser JPEG, PNG o WebP.'
      return
    }
    if (chosen.some((file) => file.size > MAX_IMAGE_SIZE)) {
      error.value = 'Cada imagen debe pesar como máximo 5 MB.'
      return
    }

    selected.value.push(...chosen.map((file) => ({ file, url: URL.createObjectURL(file) })))
  }

  function remove(index: number): void {
    const [image] = selected.value.splice(index, 1)
    if (image) URL.revokeObjectURL(image.url)
    error.value = ''
  }

  function clear(): void {
    selected.value.forEach(({ url }) => URL.revokeObjectURL(url))
    selected.value = []
    error.value = ''
  }

  onBeforeUnmount(clear)

  return { selected, error, files, handleChange, remove, clear }
}
