//! The running core's side of a bot's schedules (`crate::bots::sources::schedules`): its schedules
//! as the database keeps them now, whether the bot runs (`server/bots.rs`), and the connector of the
//! source a run's reply goes to.
use super::*;
use crate::bots::sources::schedules::{self, Host, Schedule};

pub(super) struct Live {
    pub(super) app: AppState,
    pub(super) bot_id: String,
}

impl Host for Live {
    fn schedules(&self) -> Result<Vec<Schedule>, String> {
        let bot = self.app.db.bot(&self.bot_id).map_err(failed)?;
        schedules::of_sources(&bot.ok_or("that bot no longer exists")?.bot.sources)
    }

    fn running(&self) -> bool {
        matches!(self.app.db.bot(&self.bot_id), Ok(Some(bot)) if super::super::bots::state_of(&self.app, &bot) == "running")
    }

    fn target(&self, kind: &str) -> Option<Arc<dyn Source>> {
        source_for(&self.app, &self.bot_id, kind)
    }
}
