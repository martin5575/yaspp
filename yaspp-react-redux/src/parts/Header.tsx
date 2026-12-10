import MainNavbar from '../components/MainNavbar'
import './Header.css'
import { Badge } from 'reactstrap'
import type { AppStore } from '../store/index.ts'

function Header({ store }: { store: AppStore }) {
  return (
    <header>
      <p className="text-center font-italic d-none d-sm-block">
        <Badge color="dark">yaspp</Badge>
        &nbsp; yet another sports page
      </p>
      <MainNavbar store={store} />
    </header>
  )
}
export default Header
