import * as React from 'react'
import App from './parts/App'
import Header from './parts/Header'
import Footer from './parts/Footer'

function Root({ store }) {
  return (
    <div>
      <Header store={store} />
      <App store={store} />
      <Footer />
    </div>
  )
}
export default Root
