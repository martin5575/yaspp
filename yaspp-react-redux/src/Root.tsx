import App from './parts/App'
import Header from './parts/Header'
import Footer from './parts/Footer'
import type { AppStore } from './store/index.ts'

function Root({ store }: { store: AppStore }) {
  return (
    <div>
      <Header store={store} />
      <App store={store} />
      <Footer />
    </div>
  )
}
export default Root
