export const checkName = (name: string) => {
  return (
    /^[0-9a-zA-Zㄱ-ㅎㅏ-ㅣ가-힣\s,\.'"%\(\)\+\-\:]{1,}$/gi.test(name) &&
    name.length <= 256
  )
}

// Match accented catalog names such as Berú while preserving the original query for the API.
export const foldAccents = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')

export const checkSearchName = (name: string) =>
  name.length <= 256 && checkName(foldAccents(name))
