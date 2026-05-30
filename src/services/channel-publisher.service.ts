import { config } from '../config';
import { MovieWithGenres } from '../types';
import { Keyboards } from '../utils/keyboards';
import { movieService } from './movie.service';

class ChannelPublisherService {
  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  formatMoviePost(movie: MovieWithGenres): string {
    const genres = movie.genres.map((g) => this.escapeHtml(g.genre.name)).join(', ') || 'Kiritilmagan';
    const year = movie.year || 'N/A';
    const duration = movie.duration ? `${movie.duration} daqiqa` : 'N/A';
    const description = movie.description
      ? `${this.escapeHtml(movie.description.slice(0, 500))}${movie.description.length > 500 ? '...' : ''}`
      : 'Tavsif kiritilmagan';

    return (
      `<b>${this.escapeHtml(movie.title)}</b>\n\n` +
      `Kod: <code>${movie.id}</code>\n` +
      `Yil: ${year}\n` +
      `Davomiylik: ${duration}\n` +
      `Janr: ${genres}\n` +
      `Davlat: ${movie.country ? this.escapeHtml(movie.country) : 'N/A'}\n\n` +
      `${description}`
    );
  }

  async sendMovieToMainChannel(telegram: any, movieId: number): Promise<number> {
    if (!config.channel.mainId) {
      throw new Error('MAIN_CHANNEL_ID is not configured');
    }

    const movie = await movieService.getMovieById(movieId);
    if (!movie || !movie.isActive) {
      throw new Error(`Movie not found: ${movieId}`);
    }

    const caption = this.formatMoviePost(movie);
    const replyMarkup = Keyboards.publicMoviePost(movie.id, config.bot.username).reply_markup;

    if (movie.posterFileId) {
      const sent = await telegram.sendPhoto(config.channel.mainId, movie.posterFileId, {
        caption,
        parse_mode: 'HTML',
        reply_markup: replyMarkup,
      });
      return sent.message_id;
    }

    const sent = await telegram.sendMessage(config.channel.mainId, caption, {
      parse_mode: 'HTML',
      reply_markup: replyMarkup,
    });
    return sent.message_id;
  }
}

export const channelPublisherService = new ChannelPublisherService();
