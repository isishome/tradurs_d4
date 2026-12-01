import { Notify, QNotifyAction } from 'quasar'
import { i18n } from 'src/boot/i18n'

const prod: boolean = import.meta.env.PROD

export function useAdBlock() {
  const check = ({ actions }: { actions?: Array<QNotifyAction> }) => {
    if (Math.random() > .8 && prod && !import.meta.env.QUASAR_SERVER) {
      const controller = new AbortController()
      let dismiss: (() => void) | undefined
      fetch('https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js', { signal: controller.signal }).catch(() => {
        if (controller.signal.aborted) return
        dismiss = Notify.create({
          progress: true,
          icon: 'img:/images/icons/warning.svg',
          classes: 'no-invert',
          color: 'warning',
          textColor: 'dark',
          multiLine: true,
          message: i18n.global.t('adblock.title'),
          caption: i18n.global.t('adblock.contents'),
          actions
        })
      })
      return () => {
        controller.abort()
        dismiss?.()
      }
    }
  }

  return { check }
}
