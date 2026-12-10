import React, { useState, type MouseEvent } from 'react';
import { Collapse, Nav, NavbarToggler, NavbarText, NavItem, NavLink } from 'reactstrap';
import type { AppStore } from '../store/index.ts'
import {
    dispatchSelectLeague,
    dispatchFetchYears,
    updateMatchDaysIfNecessary,
    dispatchSwitchMenu,
  } from '../store/withStore.ts'
import { getAllLeagues } from '../store/selectors.ts'
import { Icon } from './Icon'
  


function MainMenu(props: { store: AppStore; onOpenChange?: (open: boolean) => void }) {
  const [isOpen, setIsOpen] = useState(false);
  const toggle = () => {
    const next = !isOpen
    setIsOpen(next)
    if (typeof props.onOpenChange === 'function') props.onOpenChange(next)
  }

  function selectMenu(event: MouseEvent<HTMLElement>) {
    event.preventDefault()
    dispatchSwitchMenu(props.store, event.currentTarget.id)
    toggle()
  }

  function leagueChange(event: MouseEvent<HTMLElement>) {
    event.preventDefault()
    const store = props.store
    const leagueId = event.currentTarget.id
    dispatchSwitchMenu(store, 'matchs')
    dispatchSelectLeague(store, leagueId)
    dispatchFetchYears(store, leagueId)
    updateMatchDaysIfNecessary(store)
    toggle()
  }

  const store = props.store
  const state = store.getState()
  const selectedLeague = state.ui.selectedLeague;
  const leagues = getAllLeagues(state)

  return (
    <React.StrictMode>
      <NavbarToggler className='me-2' onClick={toggle} />
      <Collapse isOpen={isOpen}>
        <div className='vw-100'>
        <Nav navbar vertical="sm" fill={false}>
            <NavbarText>
                <Icon icon="futbol" />
                &nbsp;
                <b>Fußball</b>
            </NavbarText>
            {leagues.map((l) => (
            <NavItem active={l.id === selectedLeague} key={l.id}>
                <NavLink href="#" id={l.id} onClick={leagueChange}>
                  {l.name}
                </NavLink>
            </NavItem>))}
            <NavbarText>
                <b>Einstellungen</b>
            </NavbarText>
            <NavItem>
                <NavLink href="#" id="agents" onClick={selectMenu}>
                  Agenten
                </NavLink>
            </NavItem>
            <NavItem>
                <NavLink href="#" id="storage" onClick={selectMenu}>
                  Speicher
                </NavLink>
          </NavItem>
        </Nav>
        </div>
      </Collapse>
    </React.StrictMode>
  );
}

export default MainMenu;



