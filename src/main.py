"""
SAKI - Personal AI Companion
Main Application Entry Point
"""

from ai_handler import AIHandler
from config import Config
from conversation_manager import ConversationManager
from memory_manager import MemoryManager
import reminders
import web_lookup
import google_services
import briefing
from last_conversation import LastConversation, ago
import sys
import signal
import atexit
import threading
import time

# Try to import voice handler (optional)
try:
    from voice_handler import VoiceHandler
    VOICE_AVAILABLE = True
except ImportError:
    VOICE_AVAILABLE = False

# Cleanup flag to prevent double extraction
cleaned_up = False

def print_welcome():
    """Display SAKI's welcome message."""
    print("\n" + "="*50)
    print("🤖  SAKI - Your Personal AI Companion")
    print("="*50)
    print("\nHello! I'm SAKI, ready to help you with anything.")
    print("\nCommands:")
    print("  • Type your message and press Enter to chat")
    print("  • Type 'exit' or 'quit' to end the session")
    print("  • Type 'clear' to start fresh")
    print("  • Type 'save' to save current conversation")
    print("  • Type 'list' to see saved conversations")
    print("  • Type 'load' to restore a saved conversation")
    print("  • Type 'delete' to delete a saved conversation")
    print("  • Type 'memory' to manage long-term memory")
    print("  • Type 'voice on/off' to toggle voice output")
    print("  • Type 'voice stop' to stop current speech")
    print("  • Type 'v' to use voice input (speak your message)")
    print("  • Press Ctrl+E anytime to stop speech without exiting")
    print("\n" + "-"*50 + "\n")


def main():
    global conversation_history, memory_manager, cleaned_up

    # Use a mutable container so nested functions can rebind these
    state = {
        'voice_enabled': False,
        'conversation_history': [],
        'reminder_followup': False,   # next message gets the reminder tools
        'lookup_followup': False,     # next message gets the web lookup tool
        'resumed_untouched': False,   # picked up from last time, nothing said since
        'said_on_own': [],            # (time, text) of reminders she said, as context
    }
    reminder_store = reminders.ReminderStore()
    # Pick up where you left off (last_conversation.py): auto-saved after every reply.
    last_convo = LastConversation()

    def remember_conversation():
        if Config.RESUME_CONVERSATION:
            try:
                last_convo.save(state['conversation_history'])
            except OSError as e:
                print(f"⚠️  Couldn't auto-save the conversation: {e}")

    # ------------------------------------------------------------------ #
    # Helpers
    # ------------------------------------------------------------------ #

    def handle_user_message(user_input, voice_handler, memory_manager,
                            ai_handler):
        """Process a chat message and return updated history."""
        if voice_handler:
            voice_handler.stop()

        relevant_memories = memory_manager.get_relevant_memories(user_input)

        # Reminders (reminders.py): the tools only when it sounds like a
        # reminder request, or right after one was set or said ("snooze it").
        use_reminders = reminders.wants_reminder(user_input) or state['reminder_followup']
        state['reminder_followup'] = False
        # Web lookup (web_lookup.py): when it sounds like it needs fresh facts.
        use_lookup = Config.WEB_LOOKUP and (web_lookup.wants_lookup(user_input) or state['lookup_followup'])
        state['lookup_followup'] = False
        tools = (reminders.tool_specs() if use_reminders else []) + (web_lookup.tool_specs() if use_lookup else [])
        # Calendar + mail (google_services.py, once connected) and the morning briefing (briefing.py).
        if Config.GOOGLE and google_services.connected() and google_services.wants_google(user_input):
            tools += google_services.tool_specs()
        if Config.BRIEFING and briefing.wants_briefing(user_input):
            tools += briefing.tool_specs()
        private = []     # read the calendar / mail / briefing: not used for memories

        def run_tool(name, args):
            if name in google_services.WRITE_TOOL_NAMES:
                # Add / delete a calendar event: right away, but ask (y/n) after
                # reading mail / the briefing / the web in this turn (email text
                # must never be able to change the calendar).
                read_outside = any(n not in ("calendar_events",) and n not in google_services.WRITE_TOOL_NAMES
                                   for n in private) or state['lookup_followup']
                private.append(name)
                try:
                    prepared = google_services.prepare(name, args)
                    if read_outside and input(f"\n⚠️  {prepared['summary']} (y/n): ").strip().lower() != 'y':
                        print("📅 Okay, not changed.")
                        return "The user said no: nothing was changed."
                    result = google_services.run_write(name, prepared)
                except google_services.GoogleError as e:
                    print(f"📅 {e}")
                    return f"Couldn't do it: {e}"
                print(result)
                return result
            if name in google_services.TOOL_NAMES:
                private.append(name)
                try:
                    result, card = google_services.run(name, args)
                except google_services.GoogleError as e:
                    print(f"📅 {e}")
                    return f"Couldn't read it: {e}"
                print(card)
                return result
            if name == briefing.TOOL_NAME:
                private.append(name)
                data, _ = briefing.gather(ai_handler.client, reminder_store)
                print("☀️ Gathered your briefing")
                return briefing.result_for_model(data)
            if name == web_lookup.TOOL_NAME:
                try:
                    found = web_lookup.look_up(ai_handler.client, args)
                except web_lookup.WebLookupError as e:
                    print(f"🔎 {e}")
                    return f"Lookup failed: {e}"
                print(f"🔎 Looked up: {found.question}")
                for source in found.sources:
                    print(f"   · {source['title']} ({source['site']})")
                state['lookup_followup'] = True
                return web_lookup.result_for_model(found)
            try:
                result = reminders.run(reminder_store, name, args)
            except reminders.ReminderError as e:
                print(f"⏰ {e}")
                return f"Couldn't do it: {e}"
            print(f"⏰ {result.split(' [id ')[0]}")
            state['reminder_followup'] = True
            return result

        ai_response = ai_handler.get_response(
            user_message=user_input,
            conversation_history=state['conversation_history'],
            memories=relevant_memories,
            tools=tools or None,
            run_tool=run_tool if tools else None,
            proactive_lines=[text for t, text in state['said_on_own']
                             if time.time() - t < Config.PROACTIVE_CONTEXT_MINUTES * 60] or None,
        )

        if ai_response is None:
            print("⚠️  Sorry, I couldn't process that request. Please try again.\n")
            return

        print(f"🤖 SAKI: {ai_response}\n")

        if state['voice_enabled'] and voice_handler:
            voice_handler.speak(ai_response)

        # After reading the calendar / mail / briefing, her reply isn't about the
        # user themselves: only their own words count for memories.
        memory_manager.extract_and_store(
            user_input, "(SAKI answered from the user's calendar, email or briefing.)" if private else ai_response)

        state['conversation_history'].append({"role": "user",      "content": user_input})
        state['conversation_history'].append({"role": "assistant", "content": ai_response})

        if len(state['conversation_history']) > Config.MAX_HISTORY:
            state['conversation_history'] = state['conversation_history'][-Config.MAX_HISTORY:]
            if state['conversation_history'] and state['conversation_history'][0]['role'] != 'user':
                state['conversation_history'] = state['conversation_history'][1:]

        state['resumed_untouched'] = False
        remember_conversation()

    def process_command(cmd, voice_handler_ref):
        """
        Execute a single command string.
        Returns:
          'exit'      – caller should break the loop
          'continue'  – caller should continue the loop
          None        – not a command, should be treated as chat
        """
        c = cmd.lower().strip()

        # --- exit ---
        if c in ['exit', 'quit', 'bye']:
            if voice_handler_ref:
                voice_handler_ref.wait_until_done(timeout=10)
            if (not cleaned_up and not state['resumed_untouched'] and state['conversation_history']
                    and len(state['conversation_history']) >= 2):
                print("\n💭 Extracting final memories...")
                lu = state['conversation_history'][-2]['content']
                la = state['conversation_history'][-1]['content']
                if lu and la:
                    stored = memory_manager.extract_and_store(lu, la, force=True)
                    if stored > 0:
                        print(f"✅ Stored {stored} final memory/memories")
                globals()['cleaned_up'] = True
            if state['conversation_history']:
                save_choice = input("\n💾 Save this conversation? (y/n): ").strip().lower()
                if save_choice == 'y':
                    title = input("Enter title (or press Enter for auto): ").strip()
                    fp = convo_manager.save_conversation(state['conversation_history'], title or None)
                    print(f"✅ Saved to: {fp.name}")
            print("\n👋 SAKI: Goodbye! See you next time!\n")
            return 'exit'

        # --- clear ---
        if c == 'clear':
            state['conversation_history'] = []
            state['resumed_untouched'] = False
            remember_conversation()     # forget the auto-saved one too
            print("\n🔄 Conversation cleared! Starting fresh.\n")
            return 'continue'

        # --- save ---
        if c == 'save':
            if state['conversation_history']:
                title = input("Enter a title (or press Enter for auto): ").strip()
                fp = convo_manager.save_conversation(state['conversation_history'], title or None)
                print(f"\n💾 Conversation saved to: {fp.name}\n")
            else:
                print("\n⚠️  No conversation to save yet!\n")
            return 'continue'

        # --- list ---
        if c == 'list':
            convos = convo_manager.list_conversations()
            if convos:
                print("\n📚 Saved Conversations:")
                for i, cv in enumerate(convos[:10], 1):
                    print(f"  {i}. {cv['title']} - {cv['message_count']} messages")
                print()
            else:
                print("\n📭 No saved conversations yet.\n")
            return 'continue'

        # --- delete ---
        if c in ['delete', 'delete conversation']:
            convos = convo_manager.list_conversations()
            if not convos:
                print("\n📭 No saved conversations to delete.\n")
                return 'continue'
            print("\n📚 Saved Conversations:")
            for i, cv in enumerate(convos[:10], 1):
                print(f"  {i}. {cv['title']} - {cv['message_count']} messages")
            choice = input("\nEnter number to delete (or 'cancel'): ").strip()
            if choice.lower() != 'cancel':
                try:
                    idx = int(choice) - 1
                    if 0 <= idx < len(convos):
                        cv = convos[idx]
                        confirm = input(f"\n⚠️  Delete '{cv['title']}'? (yes/no): ").strip().lower()
                        if confirm == 'yes':
                            if convo_manager.delete_conversation(cv['filename']):
                                print(f"\n✅ Deleted: {cv['title']}\n")
                            else:
                                print("\n❌ Failed to delete conversation\n")
                        else:
                            print("\n❌ Cancelled\n")
                    else:
                        print("\n❌ Invalid number\n")
                except ValueError:
                    print("\n❌ Please enter a number\n")
            return 'continue'

        # --- load ---
        if c == 'load':
            convos = convo_manager.list_conversations()
            if not convos:
                print("\n📭 No saved conversations to load.\n")
                return 'continue'
            print("\n📚 Saved Conversations:")
            for i, cv in enumerate(convos[:10], 1):
                print(f"  {i}. {cv['title']} - {cv['message_count']} messages")
            choice = input("\nEnter number to load (or 'cancel'): ").strip()
            if choice.lower() != 'cancel':
                try:
                    idx = int(choice) - 1
                    if 0 <= idx < len(convos):
                        cv = convos[idx]
                        state['conversation_history'] = convo_manager.load_conversation(cv['filename'])
                        print(f"\n✅ Loaded: {cv['title']}")
                        print(f"📝 {len(state['conversation_history'])} messages restored\n")
                    else:
                        print("\n❌ Invalid number\n")
                except ValueError:
                    print("\n❌ Please enter a number\n")
            return 'continue'

        # --- voice status ---
        if c == 'voice':
            if not voice_handler_ref:
                print("\n⚠️  Voice not configured. Add FISH_API_KEY to your .env file.\n")
            else:
                status = "ON" if state['voice_enabled'] else "OFF"
                print(f"\n🎙️  Voice output is currently: {status}")
                print("   Use 'voice on' or 'voice off' to toggle")
                print("   Use 'voice stop' to stop current speech\n")
            return 'continue'

        # --- voice on ---
        if c == 'voice on':
            if not voice_handler_ref:
                print("\n⚠️  Voice not configured. Add FISH_API_KEY to your .env file.\n")
            else:
                state['voice_enabled'] = True
                print("\n🎙️  Voice output enabled\n")
            return 'continue'

        # --- voice off ---
        if c == 'voice off':
            if not voice_handler_ref:
                print("\n⚠️  Voice not configured. Add FISH_API_KEY to your .env file.\n")
            else:
                state['voice_enabled'] = False
                print("\n🔇 Voice output disabled\n")
            return 'continue'

        # --- voice stop ---
        if c == 'voice stop':
            if not voice_handler_ref:
                print("\n⚠️  Voice not configured. Add FISH_API_KEY to your .env file.\n")
            else:
                voice_handler_ref.stop()
                print("\n🔇 Speech stopped\n")
            return 'continue'

        # --- memory help ---
        if c == 'memory':
            print("\n🧠 Memory Commands:")
            print("  • memory list    - Show all stored memories")
            print("  • memory search  - Search memories by keyword")
            print("  • memory stats   - Show memory statistics")
            print("  • memory extract - Force extract from last message")
            print("  • memory dedupe  - Remove duplicate memories")
            print("  • memory delete  - Delete a specific memory")
            print("  • memory clear   - Clear all memories\n")
            return 'continue'

        # --- memory list ---
        if c == 'memory list':
            memories = memory_manager.list_all_memories()
            if memories:
                print(f"\n🧠 Stored Memories ({len(memories)} total):\n")
                for i, mem in enumerate(memories, 1):
                    print(f"{i}. [{mem['category']}] {mem['content']}")
                    print(f"   Created: {mem['created_at'][:10]} | Confidence: {mem['confidence']}")
                    if i < len(memories):
                        print()
            else:
                print("\n📭 No memories stored yet.\n")
            return 'continue'

        # --- memory search ---
        if c == 'memory search':
            query = input("Search query: ").strip()
            if query:
                results = memory_manager.search_memories(query)
                if results:
                    print(f"\n🔍 Found {len(results)} matches:\n")
                    for i, mem in enumerate(results, 1):
                        print(f"{i}. [{mem['category']}] {mem['content']}")
                        print(f"   ID: {mem['id'][:8]}... | Confidence: {mem['confidence']}")
                        print()
                else:
                    print("\n❌ No matches found.\n")
            return 'continue'

        # --- memory stats ---
        if c == 'memory stats':
            stats = memory_manager.get_statistics()
            print(f"\n📊 Memory Statistics:")
            print(f"   Total memories: {stats['total_memories']}")
            print(f"\n   By category:")
            for cat, count in stats['by_category'].items():
                if count > 0:
                    print(f"     - {cat}: {count}")
            print()
            return 'continue'

        # --- memory extract ---
        if c == 'memory extract':
            if len(state['conversation_history']) >= 2:
                lu = state['conversation_history'][-2]['content']
                la = state['conversation_history'][-1]['content']
                print("\n💭 Extracting memories from last exchange...")
                stored = memory_manager.extract_and_store(lu, la, force=True)
                print(f"✅ Stored {stored} memory/memories\n" if stored > 0 else "ℹ️  No new memories extracted\n")
            else:
                print("\n⚠️  No conversation to extract from yet.\n")
            return 'continue'

        # --- memory dedupe ---
        if c == 'memory dedupe':
            memories = memory_manager.list_all_memories()
            seen, duplicates = {}, []
            for mem in memories:
                norm = mem['content'].lower().strip()
                words = set(norm.split())
                is_dup = False
                for s_norm in seen:
                    s_words = set(s_norm.split())
                    if len(words & s_words) / max(len(words), len(s_words)) > 0.8:
                        duplicates.append(mem['id'])
                        is_dup = True
                        break
                if not is_dup:
                    seen[norm] = mem['id']
            if duplicates:
                for dup_id in duplicates:
                    memory_manager.delete_memory(dup_id)
                print(f"\n✅ Removed {len(duplicates)} duplicate(s)\n")
            else:
                print("\n✅ No duplicates found.\n")
            return 'continue'

        # --- memory delete ---
        if c == 'memory delete':
            memories = memory_manager.list_all_memories()
            if not memories:
                print("\n📭 No memories to delete.\n")
                return 'continue'
            print(f"\n🧠 Stored Memories ({len(memories)} total):\n")
            for i, mem in enumerate(memories, 1):
                print(f"{i}. [{mem['category']}] {mem['content'][:60]}...")
            choice = input("\nEnter number to delete (or 'cancel'): ").strip()
            if choice.lower() != 'cancel':
                try:
                    idx = int(choice) - 1
                    if 0 <= idx < len(memories):
                        mem = memories[idx]
                        confirm = input(f"\n⚠️  Delete: {mem['content'][:60]}...? (y/n): ").strip().lower()
                        if confirm == 'y':
                            if memory_manager.delete_memory(mem['id']):
                                print("\n✅ Memory deleted.\n")
                            else:
                                print("\n❌ Failed to delete memory.\n")
                        else:
                            print("\n❌ Cancelled.\n")
                    else:
                        print("\n❌ Invalid number\n")
                except ValueError:
                    print("\n❌ Please enter a number\n")
            return 'continue'

        # --- memory clear ---
        if c == 'memory clear':
            confirm = input("\n⚠️  Clear ALL memories? This cannot be undone! (type 'YES' to confirm): ").strip()
            if confirm == 'YES':
                if memory_manager.clear_all_memories():
                    print("\n✅ All memories cleared.\n")
                else:
                    print("\n❌ Failed to clear memories.\n")
            else:
                print("\n❌ Cancelled.\n")
            return 'continue'

        # Not a command
        return None

    # ------------------------------------------------------------------ #
    # Cleanup & signal handlers
    # ------------------------------------------------------------------ #

    def cleanup_on_exit():
        global cleaned_up
        if cleaned_up:
            return
        cleaned_up = True
        ch = state.get('conversation_history', [])
        if ch and len(ch) >= 2 and not state.get('resumed_untouched'):
            try:
                print("\n💭 Saving final memories before exit...")
                lu = ch[-2]['content']
                la = ch[-1]['content']
                if lu and la and 'memory_manager' in dir():
                    stored = memory_manager.extract_and_store(lu, la, force=True)
                    if stored > 0:
                        print(f"✅ Stored {stored} final memory/memories")
            except Exception:
                pass

    atexit.register(cleanup_on_exit)

    # Restore default Ctrl+C behaviour (clean exit, no weird interactions with input())
    signal.signal(signal.SIGINT, signal.SIG_DFL)

    # Ctrl+E global hotkey — stops speech, never interrupts the input prompt
    _vh_ref = [None]
    try:
        import keyboard
        def _on_ctrl_e():
            vh = _vh_ref[0]
            if vh:
                vh.stop()
                # Print on a new line, then reprint the "You: " prompt
                print("\n🔇 Speech stopped.", flush=True)
                print("You: ", end='', flush=True)
        keyboard.add_hotkey('ctrl+e', _on_ctrl_e)
        _keyboard_available = True
    except Exception:
        _keyboard_available = False

    # ------------------------------------------------------------------ #
    # Initialise
    # ------------------------------------------------------------------ #

    try:
        print("🔧 Initializing SAKI...")
        Config.validate()

        ai_handler    = AIHandler()
        convo_manager = ConversationManager()
        memory_manager = MemoryManager()

        voice_handler  = None
        state['voice_enabled'] = False

        if Config.FISH_API_KEY:
            try:
                from voice_handler import VoiceHandler
                voice_handler = VoiceHandler()
                state['voice_enabled'] = Config.VOICE_ENABLED_DEFAULT
                _vh_ref[0] = voice_handler
            except Exception as e:
                print(f"⚠️  Voice initialization failed: {str(e)[:60]}")
                print("   Continuing with text-only mode")

        print_welcome()
        state['conversation_history'] = []
        if Config.RESUME_CONVERSATION:
            history, saved_at = last_convo.load()
            if history:
                state['conversation_history'] = history
                state['resumed_untouched'] = True
                print(f"↩️  Picked up where you left off ({ago(saved_at)}, {len(history)} messages)."
                      " Type 'clear' to start fresh.")
                print()

        # Due reminders are said while the terminal is open (checked every few
        # seconds; if the server is running too, only one of them says each).
        def watch_reminders():
            while True:
                time.sleep(Config.REMINDER_CHECK_SECONDS)
                try:
                    due = reminder_store.claim_due()
                except Exception as e:
                    print(f"\n⚠️  Reminder check failed: {e}")
                    continue
                for r in due:
                    text = reminders.announcement(r)
                    state['said_on_own'] = (state['said_on_own'] + [(time.time(), text)])[-3:]
                    state['reminder_followup'] = True
                    print(f"\n⏰ SAKI: {text}\n", flush=True)
                    print("You: ", end='', flush=True)
                    if state['voice_enabled'] and voice_handler:
                        voice_handler.speak(text)

        threading.Thread(target=watch_reminders, daemon=True).start()

        # ------------------------------------------------------------------ #
        # Main loop
        # ------------------------------------------------------------------ #
        while True:
            try:
                user_input = input("You: ").strip()
            except EOFError:
                user_input = "exit"
            except KeyboardInterrupt:
                # Ctrl+C → clean exit
                print()
                user_input = "exit"

            if not user_input:
                continue

            # ---- voice mode (hold-V push-to-talk) ----------------------
            if user_input.lower() in ['v', 'speak']:
                if not voice_handler:
                    print("\n⚠️  Voice not configured.\n")
                    continue

                try:
                    import keyboard
                    import msvcrt
                except ImportError as e:
                    print(f"\n⚠️  Missing: {e}\n")
                    continue

                print("\n🎙️  Voice mode ON  —  hold V to speak, Enter to exit\n")

                # Drain buffered keypresses (the Enter from typing 'v')
                while msvcrt.kbhit():
                    msvcrt.getwch()
                # Wait for V and Enter to physically release
                time.sleep(0.15)
                while keyboard.is_pressed('v') or keyboard.is_pressed('enter'):
                    time.sleep(0.02)

                voice_mode_exit = False
                while not voice_mode_exit:
                    print("  [ hold V ] to speak   [ Enter ] to exit voice mode", end='\r', flush=True)

                    # Block reading raw keys — no echo to terminal
                    while True:
                        ch = msvcrt.getwch()

                        # Enter → exit voice mode
                        if ch in ('\r', '\n'):
                            print(' ' * 55, end='\r', flush=True)
                            print("🎙️  Voice mode OFF\n", flush=True)
                            voice_mode_exit = True
                            break

                        # V keydown → record
                        if ch in ('v', 'V'):
                            print(' ' * 55, end='\r', flush=True)
                            transcript = voice_handler.push_to_talk()
                            if transcript:
                                print(f"🎤 You said: {transcript}\n", flush=True)
                                result = process_command(transcript, voice_handler)
                                if result == 'exit':
                                    voice_mode_exit = True
                                    user_input = 'exit'
                                    break
                                elif result != 'continue':
                                    handle_user_message(transcript, voice_handler,
                                                        memory_manager, ai_handler)
                            # Drain key-repeat v's
                            time.sleep(0.1)
                            while msvcrt.kbhit():
                                msvcrt.getwch()
                            break  # back to outer while → show prompt again

                # If exit was triggered from inside voice mode
                if user_input.lower() == 'exit':
                    result = process_command('exit', voice_handler)
                    if result == 'exit':
                        break
                continue

            # ---- typed input: try command first, then chat ------------------
            result = process_command(user_input, voice_handler)

            if result == 'exit':
                break
            elif result == 'continue':
                continue
            else:
                # Regular chat message
                print()
                handle_user_message(
                    user_input, voice_handler,
                    memory_manager, ai_handler
                )

    except KeyboardInterrupt:
        print("\n\n👋 SAKI: Goodbye!\n")
    except Exception as e:
        print(f"\n❌ An unexpected error occurred: {str(e)}")
        print("Please check your configuration and try again.\n")
        sys.exit(1)


if __name__ == "__main__":
    main()
