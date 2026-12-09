import { createRouter, createWebHistory } from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'Player',
    component: () => import('../views/PlayerView.vue'),
  },
  {
    path: '/login',
    redirect: { name: 'Player' },
  },
]

const router = createRouter({
  history: createWebHistory('/RadioEveryDay/'),
  routes,
})

export default router
