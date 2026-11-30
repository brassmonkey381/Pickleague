import React from 'react';
import { PICKLE_POT_ENABLED } from '../../lib/features';
import { View, Text, TouchableOpacity, Modal, ScrollView, TextInput, Platform } from 'react-native';
import { KeyboardTextInput } from '@just-messin-around/expo-foundation/forms';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADIUS, SPACE, webInputFontFloor } from '@just-messin-around/expo-foundation/styles';
import { FONT } from '@just-messin-around/expo-foundation/typography';
import { Icon } from '@just-messin-around/expo-foundation/icons';
import { ThemedSwitch } from '@just-messin-around/expo-foundation/ui';
import { useAsyncPress } from '@just-messin-around/expo-foundation/hooks';
import AppDateTimePicker from '../AppDateTimePicker';
import { useTournamentDetailStyles } from './styles';
import type { TournamentDetailState } from './useTournamentDetail';
import { ToastOutlet } from '@just-messin-around/expo-foundation/toast';
import { useHoldReload } from '@just-messin-around/expo-foundation/platform';

type Props = Pick<TournamentDetailState,
  | 'showEditModal' | 'setShowEditModal' | 'saveTournamentEdits' | 'editError' | 'savingEdit'
  | 'editName' | 'setEditName' | 'editDesc' | 'setEditDesc' | 'editLocation' | 'setEditLocation'
  | 'editMinPlayers' | 'setEditMinPlayers' | 'editMaxPlayers' | 'setEditMaxPlayers'
  | 'editStartTime' | 'setEditStartTime' | 'editLengthHours' | 'setEditLengthHours'
  | 'editAnte' | 'setEditAnte' | 'editPayout' | 'setEditPayout'
  | 'editSeeding' | 'setEditSeeding' | 'showStartPicker' | 'setShowStartPicker'
  | 'editCourts' | 'setEditCourts' | 'editGenderNeutral' | 'setEditGenderNeutral'> & {
  /** PKL-088: the toggle shows only before the draw. */
  canChangeGenderNeutral?: boolean;
};

/**
 * Edit Tournament page sheet (admin). Form state lives in
 * useTournamentDetail (openEditModal seeds it from the tournament). Moved
 * from the screen in P5a; P5b swept its styles onto the tokens (44px inputs
 * and buttons, theme colours, FONT sizes). Opened from Manage > Edit and
 * from the identity row's "No date" / "No location" chips.
 */
export default function EditTournamentModal({
  showEditModal, setShowEditModal, saveTournamentEdits, editError, savingEdit,
  editName, setEditName, editDesc, setEditDesc, editLocation, setEditLocation,
  editMinPlayers, setEditMinPlayers, editMaxPlayers, setEditMaxPlayers,
  editStartTime, setEditStartTime, editLengthHours, setEditLengthHours,
  editAnte, setEditAnte, editPayout, setEditPayout,
  editSeeding, setEditSeeding, showStartPicker, setShowStartPicker,
  editCourts, setEditCourts, editGenderNeutral, setEditGenderNeutral, canChangeGenderNeutral = false,
}: Props) {
  // A resume update must not reload the app while edits are typed in (PKL-083 bug hunt #7).
  useHoldReload(showEditModal, 'form: edit tournament');
  const save = useAsyncPress(saveTournamentEdits);
  const { S, c } = useTournamentDetailStyles();
  // Android draws this Modal under the status bar (edge-to-edge is on, which
  // forces the dialog translucent), so its top clears the inset there. An iOS
  // page sheet and the web need only the sheet's own SPACE.xl.
  const insets = useSafeAreaInsets();
  const topPad = SPACE.xl + (Platform.OS === 'android' ? insets.top : 0);
  return (
    <Modal visible={showEditModal} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setShowEditModal(false)}>
      <ScrollView contentContainerStyle={[S.editModal, { paddingTop: topPad }]} keyboardShouldPersistTaps="handled">
        <Text style={S.editModalTitle}>Edit Tournament</Text>

        <Text style={S.editFieldLabel}>Name</Text>
        <TextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editName}
          onChangeText={setEditName}
          placeholder="Tournament name"
          placeholderTextColor={c.textMuted}
          maxLength={80}
        />

        <Text style={S.editFieldLabel}>Description</Text>
        <TextInput
          style={[S.editInput, S.editInputMultiline, webInputFontFloor(S.editInput)]}
          value={editDesc}
          onChangeText={setEditDesc}
          placeholder="What's this tournament about?"
          placeholderTextColor={c.textMuted}
          multiline
          numberOfLines={4}
          maxLength={500}
        />

        <Text style={S.editFieldLabel}>Start time</Text>
        <TouchableOpacity
          style={[S.editInput, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}
          onPress={() => setShowStartPicker(true)}
          activeOpacity={0.7}
        >
          <Text style={editStartTime ? S.editDateText : S.editDatePlaceholder}>
            {editStartTime
              ? editStartTime.toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' })
              : 'Tap to set'}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.xs, paddingHorizontal: SPACE.sm, paddingVertical: SPACE.xs, borderRadius: RADIUS.sm, backgroundColor: c.primaryLight }}>
            <Icon name="calendar-event" size={14} color={c.primary} />
            <Text style={S.editInlineActionText}>
              {editStartTime ? 'Change' : 'Pick'}
            </Text>
          </View>
        </TouchableOpacity>
        {editStartTime && (
          <TouchableOpacity onPress={() => setEditStartTime(null)} style={S.editInlineAction}>
            <Text style={S.editInlineDanger}>Clear start time</Text>
          </TouchableOpacity>
        )}

        <Text style={S.editFieldLabel}>Expected length (hours)</Text>
        <KeyboardTextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editLengthHours}
          onChangeText={setEditLengthHours}
          placeholder="e.g. 3, 4.5"
          placeholderTextColor={c.textMuted}
          keyboardType="decimal-pad"
          maxLength={6}
        />

        <Text style={S.editFieldLabel}>Location</Text>
        <TextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editLocation}
          onChangeText={setEditLocation}
          placeholder="Where is it being held?"
          placeholderTextColor={c.textMuted}
          maxLength={200}
        />

        <Text style={S.editFieldLabel}>Min players</Text>
        <KeyboardTextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editMinPlayers}
          onChangeText={setEditMinPlayers}
          placeholder="No minimum"
          placeholderTextColor={c.textMuted}
          keyboardType="number-pad"
          maxLength={4}
        />

        <Text style={S.editFieldLabel}>Max players (raising it promotes the waitlist)</Text>
        <KeyboardTextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editMaxPlayers}
          onChangeText={setEditMaxPlayers}
          placeholder="No cap"
          placeholderTextColor={c.textMuted}
          keyboardType="number-pad"
          maxLength={4}
        />

        {PICKLE_POT_ENABLED ? (<>
        <Text style={S.editFieldLabel}>Entry ante (pickles)</Text>
        <KeyboardTextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editAnte}
          onChangeText={setEditAnte}
          placeholder="0"
          placeholderTextColor={c.textMuted}
          keyboardType="number-pad"
          maxLength={7}
        />

        <Text style={S.editFieldLabel}>Payout structure (% per place, sum 100)</Text>
        <TextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editPayout}
          onChangeText={setEditPayout}
          placeholder="60,25,15"
          placeholderTextColor={c.textMuted}
          maxLength={40}
        />
        </>) : null}

        <Text style={S.editFieldLabel}>Seeding mode</Text>
        <View style={{ flexDirection: 'row', gap: SPACE.sm }}>
          <TouchableOpacity
            style={[S.editInput, { flex: 1, flexDirection: 'row', gap: SPACE.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: editSeeding === 'random' ? c.primaryLight : c.surface }]}
            onPress={() => setEditSeeding('random')}
            accessibilityRole="button"
            accessibilityLabel="Random seeding"
            accessibilityState={{ selected: editSeeding === 'random' }}
          >
            <Icon name="dice" size={16} color={editSeeding === 'random' ? c.primary : c.textSub} />
            <Text style={{ color: editSeeding === 'random' ? c.primary : c.textSub, fontWeight: FONT.weight.bold }}>Random</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[S.editInput, { flex: 1, flexDirection: 'row', gap: SPACE.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: editSeeding === 'elo' ? c.primaryLight : c.surface }]}
            onPress={() => setEditSeeding('elo')}
            accessibilityRole="button"
            accessibilityLabel="PLUPR-based seeding"
            accessibilityState={{ selected: editSeeding === 'elo' }}
          >
            <Icon name="chart" size={16} color={editSeeding === 'elo' ? c.primary : c.textSub} />
            <Text style={{ color: editSeeding === 'elo' ? c.primary : c.textSub, fontWeight: FONT.weight.bold }}>PLUPR-based</Text>
          </TouchableOpacity>
        </View>

        <Text style={S.editFieldLabel}>Courts (names, comma separated)</Text>
        <TextInput
          style={[S.editInput, webInputFontFloor(S.editInput)]}
          value={editCourts}
          onChangeText={setEditCourts}
          placeholder="Empty = no courts reserved"
          placeholderTextColor={c.textMuted}
          maxLength={200}
          accessibilityLabel="Court names, comma separated. Leave empty for no courts reserved."
        />
        <Text style={[S.note, { marginTop: SPACE.xxs }]}>
          {editCourts.trim()
            ? 'Matches are called to these courts in order; players get a push when theirs is called.'
            : 'No courts reserved: players find an open court and play their next match.'}
        </Text>

        {canChangeGenderNeutral ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: SPACE.sm, marginTop: SPACE.md }}>
            <View style={{ flex: 1 }}>
              <Text style={S.editFieldLabel}>Gender neutral</Text>
              <Text style={S.note}>{editGenderNeutral
                ? 'Any players make a team (MLP: any 4). Only the overall PLUPR changes.'
                : 'MLP teams are 2 men and 2 women. Can change until the draw.'}</Text>
            </View>
            <ThemedSwitch value={editGenderNeutral} onValueChange={setEditGenderNeutral} />
          </View>
        ) : null}

        {editError && (
          <Text style={S.editErrorText}>{editError}</Text>
        )}

        <TouchableOpacity
          style={[S.editSaveBtn, (savingEdit || save.busy) && S.editSaveBtnDisabled]}
          onPress={save.press}
          disabled={savingEdit || save.busy}
        >
          <Text style={S.editSaveBtnText}>{savingEdit || save.busy ? 'Saving…' : 'Save Changes'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={S.editCancelBtn} onPress={() => setShowEditModal(false)}>
          <Text style={S.editCancelBtnText}>Cancel</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Datetime picker MUST live inside the edit Modal so its position:fixed
          overlay shares the same stacking context. Otherwise on web the page-
          sheet Modal renders above the picker and it appears hidden until
          the edit modal closes. */}
      <AppDateTimePicker
        visible={showStartPicker}
        value={editStartTime ?? new Date()}
        onChange={d => { setEditStartTime(d); setShowStartPicker(false); }}
        onClose={() => setShowStartPicker(false)}
      />
      {/* Toasts and the pickle rain show above this Modal. */}
      <ToastOutlet />
    </Modal>
  );
}
