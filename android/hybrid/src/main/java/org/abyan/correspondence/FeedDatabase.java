package org.abyan.correspondence;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.lifecycle.LiveData;
import androidx.room.*;
import java.util.List;

@Database(entities={FeedDatabase.Article.class, FeedDatabase.Sync.class},version=1,exportSchema=false)
public abstract class FeedDatabase extends RoomDatabase {
    @Entity(tableName="article") public static class Article {
        @PrimaryKey @NonNull public String id="";
        public String title,kind,summary,body,images,published;
    }
    @Entity(tableName="sync") public static class Sync {
        @PrimaryKey public int id;
        public long updated;
    }
    @Dao public interface Feed {
        @Query("SELECT * FROM article ORDER BY published DESC,id") LiveData<List<Article>> articles();
        @Query("SELECT updated FROM sync WHERE id=1") LiveData<Long> updated();
        @Query("DELETE FROM article") void clear();
        @Insert void insert(List<Article> articles);
        @Insert(onConflict=OnConflictStrategy.REPLACE) void mark(Sync sync);
        @Transaction default void replace(List<Article> rows){
            clear();insert(rows);Sync sync=new Sync();sync.id=1;sync.updated=System.currentTimeMillis();mark(sync);
        }
    }
    public abstract Feed feed();
    private static FeedDatabase instance;
    static synchronized FeedDatabase get(Context c){
        if(instance==null)instance=Room.databaseBuilder(c.getApplicationContext(),FeedDatabase.class,"public-feed.db").build();
        return instance;
    }
}
