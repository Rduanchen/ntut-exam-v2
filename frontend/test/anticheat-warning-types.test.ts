import { flushPromises, mount } from '@vue/test-utils';
import axios from 'axios';
import { createPinia } from 'pinia';
import { createVuetify } from 'vuetify';
import * as components from 'vuetify/components';
import * as directives from 'vuetify/directives';
import { describe, expect, it, vi } from 'vitest';
import { useAnticheatStore } from '../src/stores/anticheat.store';
import { socket } from '../src/plugins/socket';
import AnticheatView from '../src/views/anticheat/AnticheatView.vue';
import AnticheatFilterBar from '../src/views/anticheat/components/AnticheatFilterBar.vue';

vi.mock('../src/plugins/socket', () => ({ socket: { on: vi.fn() } }));

const vuetify = createVuetify({ components, directives });

function mountView() {
  const pinia = createPinia();
  const store = useAnticheatStore(pinia);
  vi.spyOn(store, 'fetchAlerts').mockResolvedValue();
  store.alerts = [
    { type: 'PUBLIC_INTERNET_REACHABLE', message: 'Internet reachable' },
    { type: 'USB_STORAGE_INSERTED', message: '偵測到新增 USB 儲存裝置（教室隨身碟）' },
    { type: 'network', message: 'User disconnected' },
    { type: 'network', message: 'User reconnected' },
    { type: 'APP_ON_QUIT', message: 'Window close attempted' },
    { type: 'FUTURE_ALERT', message: 'Unknown event' }
  ].map((alert, index) => ({ ...alert, id: index + 1, testId: 'student-1', isOk: false }));

  return mount(AnticheatView, { global: { plugins: [pinia, vuetify] } });
}

describe('anti-cheat warning types', () => {
  it('renders clear labels for monitoring, disconnect, reconnect, and quit events', () => {
    const wrapper = mountView();
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td')[3].text())).toEqual([
      '可連通外網',
      'USB 儲存裝置插入',
      '裝置連線事件',
      '裝置連線事件',
      '應用程式異常退出',
      '未識別警告（FUTURE_ALERT）'
    ]);
    wrapper.unmount();
  });

  it('offers the network filter and matches lowercase backend records', async () => {
    const wrapper = mountView();
    const filter = wrapper.getComponent(AnticheatFilterBar);
    const typeSelect = filter.getComponent(components.VSelect);
    expect(typeSelect.props('items')).toEqual(expect.arrayContaining([
      expect.objectContaining({ value: 'NETWORK', title: '裝置連線事件' }),
      expect.objectContaining({ value: 'PUBLIC_INTERNET_REACHABLE', title: '可連通外網' }),
      expect.objectContaining({ value: 'USB_STORAGE_INSERTED', title: 'USB 儲存裝置插入' })
    ]));

    typeSelect.vm.$emit('update:modelValue', 'NETWORK');
    await wrapper.vm.$nextTick();
    expect(wrapper.findAll('tbody tr').map((row) => row.findAll('td')[4].text())).toEqual([
      'User disconnected', 'User reconnected'
    ]);
    wrapper.unmount();
  });

  it('refreshes the USB display name on the existing row when an update arrives', async () => {
    const registration = vi.mocked(socket.on);
    registration.mockClear();
    const wrapper = mountView();
    const updatedMessage = '偵測到新增 USB 儲存裝置（另一支隨身碟）';
    const request = vi.spyOn(axios, 'get').mockResolvedValue({ data: [{
      id: 2, testId: 'student-1', type: 'USB_STORAGE_INSERTED', isOk: false, message: updatedMessage
    }] });
    try {
      expect(wrapper.text()).toContain('教室隨身碟');
      const subscription = registration.mock.calls.find(([event]) => event === 'data-update');
      expect(subscription).toBeDefined();
      subscription![1]({ type: 'anticheat' });
      await flushPromises();

      const rows = wrapper.findAll('tbody tr');
      expect(rows).toHaveLength(1);
      expect(rows[0].text()).toContain(updatedMessage);
    } finally {
      request.mockRestore();
      wrapper.unmount();
    }
  });
});
